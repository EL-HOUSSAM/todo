<?php
// api.php
header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: no-store");

$dataFile = __DIR__ . "/tasks.json";

function ensureDataFile($dataFile) {
  if (!file_exists($dataFile)) {
    file_put_contents($dataFile, json_encode(["tasks" => []], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
  }
}

function readData($dataFile) {
  ensureDataFile($dataFile);
  $raw = file_get_contents($dataFile);
  $json = json_decode($raw, true);
  if (!is_array($json) || !isset($json["tasks"]) || !is_array($json["tasks"])) {
    return ["tasks" => []];
  }
  return $json;
}

function writeDataAtomic($dataFile, $data) {
  $fp = fopen($dataFile, "c+");
  if (!$fp) return false;

  // File lock for shared hosting safety
  if (!flock($fp, LOCK_EX)) { fclose($fp); return false; }

  ftruncate($fp, 0);
  rewind($fp);
  $payload = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
  fwrite($fp, $payload);
  fflush($fp);
  flock($fp, LOCK_UN);
  fclose($fp);
  return true;
}

function send($status, $obj) {
  http_response_code($status);
  echo json_encode($obj, JSON_UNESCAPED_UNICODE);
  exit;
}

function genId() {
  return "id_" . bin2hex(random_bytes(6)) . "_" . dechex(time());
}

function todayKey($iso) {
  $ts = strtotime($iso);
  return date("Y-m-d", $ts);
}

function applyAutoDone(&$task) {
  $hasSubs = isset($task["subtasks"]) && is_array($task["subtasks"]) && count($task["subtasks"]) > 0;
  $allDone = $hasSubs;

  if ($hasSubs) {
    foreach ($task["subtasks"] as $s) {
      if (empty($s["done"])) { $allDone = false; break; }
    }
  } else {
    $allDone = false;
  }

  if ($allDone) {
    $task["done"] = true;
    if (empty($task["completedAt"])) $task["completedAt"] = date("c");
  } else {
    $task["done"] = false;
    $task["completedAt"] = null;
  }
}

$action = $_GET["action"] ?? "";
$method = $_SERVER["REQUEST_METHOD"] ?? "GET";

$data = readData($dataFile);
$tasks = &$data["tasks"];

// GET tasks
if ($method === "GET" && $action === "tasks") {
  send(200, ["tasks" => $tasks]);
}

// POST add task
if ($method === "POST" && $action === "addTask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $title = trim((string)($body["title"] ?? ""));
  if ($title === "") send(400, ["error" => "title is required"]);
  $createdRaw = trim((string)($body["createdAt"] ?? ""));
  $createdAt = null;
  if ($createdRaw !== "") {
    $dt = DateTime::createFromFormat("Y-m-d", $createdRaw);
    $errors = DateTime::getLastErrors();
    if (!$dt || ($errors["warning_count"] ?? 0) > 0 || ($errors["error_count"] ?? 0) > 0) send(400, ["error" => "invalid createdAt date"]);
    $dt->setTime(0, 0, 0);
    $createdAt = $dt->format("c");
  } else {
    $createdAt = date("c");
  }

  $task = [
    "id" => genId(),
    "title" => $title,
    "createdAt" => $createdAt,
    "done" => false,
    "completedAt" => null,
    "subtasks" => []
  ];
  array_unshift($tasks, $task);

  if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
  send(201, ["task" => $task]);
}

// PUT edit task title
if ($method === "POST" && $action === "editTask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $id = (string)($body["id"] ?? "");
  $title = trim((string)($body["title"] ?? ""));
  if ($id === "" || $title === "") send(400, ["error" => "id and title are required"]);

  foreach ($tasks as &$t) {
    if ($t["id"] === $id) {
      $t["title"] = $title;
      if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
      send(200, ["task" => $t]);
    }
  }
  send(404, ["error" => "Task not found"]);
}

// DELETE task
if ($method === "POST" && $action === "deleteTask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $id = (string)($body["id"] ?? "");
  if ($id === "") send(400, ["error" => "id is required"]);

  $before = count($tasks);
  $tasks = array_values(array_filter($tasks, fn($t) => $t["id"] !== $id));
  $data["tasks"] = $tasks;

  if (count($tasks) === $before) send(404, ["error" => "Task not found"]);
  if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
  send(200, ["ok" => true]);
}

// POST add subtask
if ($method === "POST" && $action === "addSubtask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $id = (string)($body["id"] ?? "");
  $title = trim((string)($body["title"] ?? ""));
  if ($id === "" || $title === "") send(400, ["error" => "id and title are required"]);

  foreach ($tasks as &$t) {
    if ($t["id"] === $id) {
      $sub = [
        "id" => genId(),
        "title" => $title,
        "createdAt" => date("c"),
        "done" => false,
        "completedAt" => null
      ];
      if (!isset($t["subtasks"]) || !is_array($t["subtasks"])) $t["subtasks"] = [];
      $t["subtasks"][] = $sub;

      // adding subtask reopens main task
      $t["done"] = false;
      $t["completedAt"] = null;

      if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
      send(201, ["task" => $t]);
    }
  }
  send(404, ["error" => "Task not found"]);
}

// POST toggle subtask
if ($method === "POST" && $action === "toggleSubtask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $id = (string)($body["id"] ?? "");
  $sid = (string)($body["sid"] ?? "");
  if ($id === "" || $sid === "") send(400, ["error" => "id and sid are required"]);

  foreach ($tasks as &$t) {
    if ($t["id"] === $id) {
      foreach ($t["subtasks"] as &$s) {
        if ($s["id"] === $sid) {
          $s["done"] = empty($s["done"]);
          $s["completedAt"] = $s["done"] ? date("c") : null;

          applyAutoDone($t);

          if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
          send(200, ["task" => $t]);
        }
      }
      send(404, ["error" => "Subtask not found"]);
    }
  }
  send(404, ["error" => "Task not found"]);
}

// POST edit subtask title
if ($method === "POST" && $action === "editSubtask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $id = (string)($body["id"] ?? "");
  $sid = (string)($body["sid"] ?? "");
  $title = trim((string)($body["title"] ?? ""));
  if ($id === "" || $sid === "" || $title === "") send(400, ["error" => "id, sid, title are required"]);

  foreach ($tasks as &$t) {
    if ($t["id"] === $id) {
      foreach ($t["subtasks"] as &$s) {
        if ($s["id"] === $sid) {
          $s["title"] = $title;
          if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
          send(200, ["task" => $t]);
        }
      }
      send(404, ["error" => "Subtask not found"]);
    }
  }
  send(404, ["error" => "Task not found"]);
}

// POST delete subtask
if ($method === "POST" && $action === "deleteSubtask") {
  $body = json_decode(file_get_contents("php://input"), true) ?? [];
  $id = (string)($body["id"] ?? "");
  $sid = (string)($body["sid"] ?? "");
  if ($id === "" || $sid === "") send(400, ["error" => "id and sid are required"]);

  foreach ($tasks as &$t) {
    if ($t["id"] === $id) {
      $before = count($t["subtasks"]);
      $t["subtasks"] = array_values(array_filter($t["subtasks"], fn($s) => $s["id"] !== $sid));
      if (count($t["subtasks"]) === $before) send(404, ["error" => "Subtask not found"]);

      applyAutoDone($t);

      if (!writeDataAtomic($dataFile, $data)) send(500, ["error" => "cannot write data"]);
      send(200, ["task" => $t]);
    }
  }
  send(404, ["error" => "Task not found"]);
}

// GET completed days
if ($method === "GET" && $action === "completedDays") {
  $groups = [];
  foreach ($tasks as $t) {
    if (!empty($t["done"]) && !empty($t["completedAt"])) {
      $day = todayKey($t["completedAt"]);
      $groups[$day] = ($groups[$day] ?? 0) + 1;
    }
  }
  krsort($groups);
  $days = [];
  foreach ($groups as $day => $count) $days[] = ["day" => $day, "count" => $count];
  send(200, ["days" => $days]);
}

// GET completed by day
if ($method === "GET" && $action === "completed") {
  $day = trim((string)($_GET["day"] ?? ""));
  if ($day === "") send(400, ["error" => "day is required (YYYY-MM-DD)"]);

  $out = [];
  foreach ($tasks as $t) {
    if (!empty($t["done"]) && !empty($t["completedAt"]) && todayKey($t["completedAt"]) === $day) {
      $out[] = $t;
    }
  }
  usort($out, fn($a,$b) => strcmp((string)$b["completedAt"], (string)$a["completedAt"]));
  send(200, ["tasks" => $out]);
}

send(404, ["error" => "Not found"]);

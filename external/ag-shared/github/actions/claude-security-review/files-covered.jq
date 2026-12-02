# Distinct files in $scope that Claude read in full. A file counts only when the line numbers in its
# successful Read results (lines start "<number>" then a tab or "→") cover every line, 1 to $lines[file], so a first
# page of a long file, a failed or denied read, or output cut short doesn't count. Paths are made
# relative to the repository root ($roots: absolute forms of it, each ending in /).
([.[] | select(.type == "user") | .message.content[]? | select(.type == "tool_result" and .is_error != true)
    | {key: .tool_use_id,
       value: ((.content | if type == "array" then map(.text? // "") | join("\n") else (. // "") end)
               | [splits("\n") | capture("^\\s*(?<n>[0-9]+)(\t|→)")? | .n | tonumber])}]
 | from_entries) as $results
| [.[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use" and .name == "Read")
    | select($results[.id] != null)
    | $results[.id] as $nums
    | .input.file_path as $p
    | ([$roots[] | select(. as $r | $p | startswith($r))][0]) as $r
    | {path: ((if $r then $p[($r | length):] else $p end) | sub("^\\./"; "")), nums: $nums}
    | select(.path as $f | $scope | index($f))]
| group_by(.path)
| map({path: .[0].path, ranges: ([.[] | select(.nums | length > 0) | [(.nums | min), (.nums | max)]] | sort)})
| map(select(
    ($lines[.path] // 0) as $n
    | $n == 0 or ((reduce .ranges[] as $r ({end: 0}; if $r[0] <= .end + 1 then .end = ([.end, $r[1]] | max) else . end)).end >= $n)))
| map(.path)

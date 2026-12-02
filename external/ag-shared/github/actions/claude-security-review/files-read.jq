# Distinct files in $scope that Claude read successfully: Read calls whose tool result is not an error,
# with paths made relative to the repository root ($roots: absolute forms of it, each ending in /)
([.[] | select(.type == "user") | .message.content[]? | select(.type == "tool_result" and .is_error != true) | .tool_use_id]) as $ok
| [.[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use" and .name == "Read")
    | select(.id as $id | $ok | index($id))
    | .input.file_path as $p
    | ([$roots[] | select(. as $r | $p | startswith($r))][0]) as $r
    | (if $r then $p[($r | length):] else $p end) | sub("^\\./"; "")]
| unique
| map(select(. as $f | $scope | index($f)))

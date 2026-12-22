#!/bin/sh
# Run against a target sysroot, never against the workstation's shared objects.
set -eu
so=${1:?module}
shift
test "$#" -gt 0
readelf -h "$so" | grep -q 'Machine:.*AArch64'
readelf -d "$so" | grep -q 'NEEDED.*libcurl.so.4]'
nm -D --defined-only "$so" | grep -q ' T custom_init_jsapis$'
missing=$({ nm -D --defined-only "$@" | awk 'NF>=3 {gsub(/@@/,"@",$NF); print $NF; sub(/@.*/,"",$NF); print $NF}'; echo :; nm -D -u "$so" | awk '$1=="U" {print $2}'; } | awk '$0==":" {check=1;next} !check {seen[$0]=1;next} !seen[$0]')
if test -n "$missing"; then printf 'Missing target exports:\n%s\n' "$missing" >&2; exit 1; fi
echo 'AArch64 network module: loader, curl and required symbols OK'

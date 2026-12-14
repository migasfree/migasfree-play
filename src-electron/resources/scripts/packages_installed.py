import json
import sys
from migasfree_client.command import MigasFreeCommand

mfc = MigasFreeCommand()

installed = []
packages = []

# Find JSON argument (list of packages)
for arg in sys.argv[1:]:
    # Simple heuristic: starts with [ and ends with ]
    if arg.strip().startswith('[') and arg.strip().endswith(']'):
        try:
            packages = json.loads(arg)
            break
        except ValueError:
            continue

# Fallback/Backward compatibility
if not packages:
    if len(sys.argv) > 1 and not sys.argv[1].startswith('--'):
        try:
            packages = json.loads(sys.argv[1])
        except ValueError:
            pass
    elif len(sys.argv) > 2:
        try:
            packages = json.loads(sys.argv[2])
        except ValueError:
            pass

seen = set()
for pkg in packages:
    if pkg not in seen:
        seen.add(pkg)
        if mfc.pms.is_installed(pkg):
            installed.append(pkg)

print(json.dumps(installed))

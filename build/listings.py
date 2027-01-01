import os
import re
import shutil
import subprocess
import sys

tree, antt, out = sys.argv[1], sys.argv[2], sys.argv[3]
always = ['//antt:collections', '//antt:native', '//antt:seplogic', '//antt:std', '//antt:text']


def rules(package):
    text = open(os.path.join(tree, package, 'BUILD.bazel')).read()
    found = {}
    for match in re.finditer(r'^(antt_library|antt_own_library)\(', text, re.M):
        kind, depth, end = match.group(1), 1, match.end()
        while depth:
            depth += {'(': 1, ')': -1}.get(text[end], 0)
            end += 1
        body = text[match.end():end - 1]
        name = re.search(r'name = "([^"]+)"', body).group(1)
        folder = re.search(r'folder = "([^"]+)"', body)
        deps_match = re.search(r'deps = \[(.*?)\]', body, re.S)
        deps = re.findall(r'"([^"]+)"', deps_match.group(1)) if deps_match else []
        deps = [d if d.startswith('//') else '//%s%s' % (package, d) for d in deps]
        if kind == 'antt_library':
            deps = always + deps
            place = folder.group(1) if folder else package
        else:
            place = '%s/%s' % (package, folder.group(1))
        found[name] = (place, deps)
    return found


def split(label):
    label = label[2:]
    if ':' in label:
        package, name = label.split(':')
    else:
        package, name = label, label.rsplit('/', 1)[-1]
    return package, name


seen = {}


def visit(label):
    if label in seen:
        return
    package, name = split(label)
    place, deps = rules(package)[name]
    seen[label] = place
    for dep in deps:
        visit(dep)


visit('//compiler/backend/abi/tables/assembly')
work = out + '.tree'
shutil.rmtree(work, ignore_errors=True)
for place in sorted(set(seen.values())):
    source = os.path.realpath(os.path.join(tree, place))
    os.makedirs(os.path.join(work, place), exist_ok=True)
    shutil.copy(os.path.join(source, 'antt-project.json'), os.path.join(work, place, 'antt-project.json'))
    shutil.copytree(os.path.join(source, 'src'), os.path.join(work, place, 'src'))
print(len(set(seen.values())), 'antt libraries laid out', file=sys.stderr)
printed = subprocess.run(
    [antt, 'nf', '--whole', '--no-cache', os.path.join(work, 'compiler/backend/abi/tables/assembly/src/Print.antt'), 'text'],
    check=True, capture_output=True, text=True).stdout
header = open(os.path.join(tree, 'compiler/backend/abi/tables/listings/line.rt')).read()
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w') as f:
    f.write(header)
    f.write(printed.replace('"', ''))

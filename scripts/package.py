from pathlib import Path
import argparse,hashlib,json,zipfile

root=Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser(description='Build local Yanji development archives without publishing.')
parser.add_argument('--out-dir',default='dist/dev')
args=parser.parse_args()
output=(root/args.out_dir).resolve()
output.mkdir(parents=True,exist_ok=True)
edge=json.loads((root/'yanji-edge/manifest.json').read_text(encoding='utf-8'))['version']
zotero=json.loads((root/'zotero/manifest.json').read_text(encoding='utf-8'))['version']
xpi=output/f'yanji-zotero-{zotero}.xpi'
def add_file(archive,name,data):
    info=zipfile.ZipInfo(name,(1980,1,1,0,0,0))
    info.compress_type=zipfile.ZIP_DEFLATED
    info.external_attr=0o644<<16
    archive.writestr(info,data)
with zipfile.ZipFile(xpi,'w') as archive:
    for file in sorted((root/'zotero').rglob('*')):
        if file.is_file() and file.name!='updates.json': add_file(archive,file.relative_to(root/'zotero').as_posix(),file.read_bytes())
bundle=output/f'yanji-edge-zotero-dev-{edge}.zip'
with zipfile.ZipFile(bundle,'w') as archive:
    for file in sorted((root/'yanji-edge').rglob('*')):
        if file.is_file(): add_file(archive,'yanji-edge/'+file.relative_to(root/'yanji-edge').as_posix(),file.read_bytes())
    add_file(archive,xpi.name,xpi.read_bytes())
    add_file(archive,'DEVELOPMENT.md',(root/'docs/DEVELOPMENT.md').read_bytes())
for file in [xpi,bundle]:
    with zipfile.ZipFile(file) as archive: assert archive.testzip() is None
report={'edge':edge,'zotero':zotero,'developmentBuild':True,'files':[{'name':file.name,'bytes':file.stat().st_size,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()} for file in [xpi,bundle]]}
(output/'build-manifest.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report,ensure_ascii=True))

"""Execute the real local calculation; save complete JSON to an explicitly named output."""
import argparse,json
from pathlib import Path
from main import demo,DemoOptions,DEFAULT
p=argparse.ArgumentParser();p.add_argument('--output',default='resultado_demo.json');p.add_argument('--record-id',default=DEFAULT);p.add_argument('--channel',choices=['Z','N','E','recorded'],default='E');p.add_argument('--trace',action='store_true');args=p.parse_args()
result=demo(DemoOptions(record_id=args.record_id,channel=args.channel,include_trace=args.trace))
Path(args.output).write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf-8')
print(json.dumps({'modelo':result['extraction']['model'],'registro':result['analysis']['record'],'respuesta':result['analysis']['response'],'archivo':args.output},ensure_ascii=False,indent=2))

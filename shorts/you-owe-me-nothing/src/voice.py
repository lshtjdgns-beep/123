import json,re,difflib,numpy as np,soundfile as sf
from math import gcd
from scipy.signal import resample_poly
from supertonic import TTS
from faster_whisper import WhisperModel
L=json.load(open('script.json')); t=TTS(); SR=t.sample_rate
m=WhisperModel('small',compute_type='int8')
norm=lambda s:re.sub(r'[^가-힣0-9a-zA-Z]','',s)
def rs(w,a,b): g=gcd(a,b); return resample_poly(w,b//g,a//g)
def trim(w):
    e=np.convolve(np.abs(w),np.ones(441)/441,'same'); i=np.where(e>.006)[0]
    return w[max(0,i[0]-900):i[-1]+2600]
def synth(x):
    croc=x['who']=='croc'; best=None
    for k in range(5):
        np.random.seed(100+k)
        w,_=t.synthesize(x['text'],t.get_voice_style('M2' if croc else 'M5'),total_steps=16,speed=1.0 if croc else 1.12,lang='ko')
        w=trim(np.squeeze(w).astype(float))
        if croc: w=resample_poly(w,112,100)   # lower + slower = heavier voice
        seg,_=m.transcribe(rs(w,SR,16000).astype(np.float32),language='ko',word_timestamps=True,beam_size=5)
        ws=[(q.word,q.start,q.end) for s in seg for q in s.words]
        hyp=norm(''.join(q[0] for q in ws)); r=difflib.SequenceMatcher(None,norm(x['text']),hyp).ratio()
        if best is None or r>best[0]: best=(r,w,ws,hyp)
        if r>.97: break
    return best
def align(text,ws,dur):
    cs=[];ct=[]
    for w,s,e in ws:
        c=norm(w)
        for i,ch in enumerate(c): cs.append(ch); ct.append((s+(e-s)*i/len(c),s+(e-s)*(i+1)/len(c)))
    toks=text.split(); ref=''.join(norm(k) for k in toks)
    st=[None]*(len(ref)+1)
    for a,b,n in difflib.SequenceMatcher(None,ref,''.join(cs),autojunk=False).get_matching_blocks():
        for i in range(n): st[a+i]=ct[b+i][0]
    st[0]=st[0] if st[0] is not None else 0.0; st[-1]=dur-.05
    kn=[i for i,v in enumerate(st) if v is not None]; full=np.interp(range(len(st)),kn,[st[i] for i in kn])
    out=[];p=0
    for k in toks: out.append([k,float(full[p])]); p+=len(norm(k))
    return out
tl=[];T=0.35;buf=[]
for x in L:
    r,w,ws,hyp=synth(x); w=w/np.sqrt((w[np.abs(w)>.02]**2).mean())*.13
    d=len(w)/SR; wd=align(x['text'],ws,d)
    print(f"{x['id']:7s} {T:6.2f} +{d:4.2f} match={r:.2f} {hyp}")
    buf.append((T,w)); tl.append(dict(id=x['id'],who=x['who'],start=T,end=T+d,words=[[a,T+b] for a,b in wd])); T+=d+x['gap']
out=np.zeros(int(T*SR)+SR)
for s,w in buf: i=int(s*SR); out[i:i+len(w)]+=w
out=out[:int(T*SR)]; sf.write('voice.wav',out,SR); json.dump(dict(dur=T,lines=tl),open('timeline.json','w'),ensure_ascii=False,indent=1); print('TOTAL',T)

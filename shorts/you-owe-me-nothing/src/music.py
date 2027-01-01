# original score + sound effects, synthesised from scratch
import json,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,fftconvolve
SR=44100; tl=json.load(open('timeline.json')); D=tl['dur']; N=int(D*SR); L={l['id']:l for l in tl['lines']}
S=lambda i:L[i]['start']; W=lambda i,n:L[i]['words'][n][1]
rs=np.random.RandomState(7); M=np.zeros((N+SR*6,2)); X=np.zeros_like(M)
flt=lambda x,f,k='low',o=2:sosfilt(butter(o,np.array(f)/(SR/2),k,output='sos'),x)
def put(B,t,x,g=1,p=0):
    i=int(t*SR)
    if i<0: x=x[-i:]; i=0
    x=x[:len(B)-i]; B[i:i+len(x),0]+=x*g*np.sqrt((1-p)/2)*1.414; B[i:i+len(x),1]+=x*g*np.sqrt((1+p)/2)*1.414
hz=lambda m:440*2**((m-69)/12); T=lambda d:np.arange(int(d*SR))/SR
def pad(m,d,br=700):
    t=T(d); x=sum(((t*hz(m)*(1+c)+ph)%1*2-1) for c,ph in((-.003,.1),(0,.4),(.0035,.7)))/3
    return flt(x,br)*np.minimum(1,t/1.2)*np.minimum(1,(d-t)/1.2)
def bell(m,d=2.6):
    t=T(d); f=hz(m); return (np.sin(2*np.pi*f*t)+.5*np.sin(2*np.pi*f*2.001*t)*np.exp(-t*3)+.22*np.sin(2*np.pi*f*3.99*t)*np.exp(-t*7))*np.exp(-t*2.1)*np.minimum(1,t/.004)
def boom(f0=95,f1=34,d=1.4): t=T(d); f=f1+(f0-f1)*np.exp(-t*9); return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*3.2)
def whoosh(d=.45): t=T(d); return flt(rs.randn(len(t)),[500,3800],'band')*np.sin(np.pi*t/d)**2
def drop(f=900): t=T(.22); return np.sin(2*np.pi*np.cumsum(f+1500*t/.22)/SR)*np.exp(-t*24)
def tick(f=420): t=T(.13); return (np.sin(2*np.pi*f*t)*np.exp(-t*50)+flt(rs.randn(len(t)),[900,3200],'band')*np.exp(-t*38)*.8)
def snap(): t=T(.35); return flt(rs.randn(len(t)),[700,6500],'band')*np.exp(-t*30)*1.5+np.sin(2*np.pi*170*t)*np.exp(-t*24)
def splash(d=1.0): t=T(d); return flt(rs.randn(len(t)),[350,2600],'band')*np.exp(-t*4)*np.minimum(1,t/.03)
hit=S('gone'); hit=W('gone',4)+.01
# chords: Dm . Bb . Gm . A  (dark) -> warm F major for real kindness
ch=[[38,50,53,57],[34,50,53,58],[31,50,55,58],[33,49,52,57]]
bars=[];t=0;i=0
while t<D: 
    c=ch[i%4]; d=3.66
    if S('real')-.3<=t+1<S('fake')-.3: c=[41,53,57,60]
    mute=hit-.1<t+1.5<S('psych')-.3
    if not mute:
        for k,m in enumerate(c): put(M,t,pad(m,d+1.2,520 if k else 260),.17 if k else .3,(-.5,.0,.5,.3)[k])
    bars.append((t,c)); t+=d; i+=1
pat=[0,2,3,2,1,3,2,1]
for t0,c in bars:
    for k in range(8):
        tt=t0+k*3.66/8
        if hit-.3<tt<S('psych')-.1 or tt>D-1.3 or (k%2 and tt<S('thirst')): continue
        n=c[1:][pat[k]%3]+(24 if k%4==3 else 12); put(M,tt,bell(n),.085*(1 if k%2==0 else .65),np.sin(k*1.9)*.5)
for a,b in((S('refuse'),hit-.2),(S('votes'),S('real')-.3),(S('end'),D-.9)):       # heartbeat
    q=a
    while q<b: put(X,q,boom(70,42,.3),.42); put(X,q+.2,boom(64,40,.3),.28); q+=.86
night=flt(rs.randn(len(M)),[180,900],'band')*(.6+.4*np.sin(np.arange(len(M))/SR*.7)); put(M,0,night,.018)
cuts=['thirst','smile','days','thread','oneday','refuse','gone','psych','votes','no','real','fake','end']
for c in cuts: put(X,S(c)-.34,whoosh(),.14,rs.uniform(-.4,.4))
put(X,0,boom(),.55); put(X,W('hook2',3)-.05,boom(120,36),.85); put(X,W('hook2',3)-.05,snap(),.18)
put(X,S('smile')-.05,splash(),.16,.3)
for q in np.arange(S('drink')+.3,S('days'),.47): put(X,q,drop(700+rs.randint(500)),.10,-.2)
for k in range(1,3): put(X,S('days')+k*(S('thread')-S('days'))/2.5,bell(74,1.5),.10)
for k in range(6): put(X,W('thread',2)-.1+k*2.6/6+.1,tick(360+k*45),.42,-.1)
put(X,W('refuse',4),boom(110,40),.5)
for k in range(7): put(X,W('refuse',4)+k*.1,tick(300+k*30),.22,(-1)**k*.5)
put(X,hit-.5,whoosh(.55),.35); put(X,hit,snap(),1.0); put(X,hit,boom(140,28,2.2),1.25); put(X,hit+.03,splash(1.5),.3)
for q in(.9,1.35,1.9): put(X,hit+q,drop(600),.13,.3)
put(X,W('psych',2)-.05,bell(81,1.6),.16); put(X,W('rule',2)+.0,whoosh(.5),.12)
put(X,W('rule',3)+.18,boom(130,38),1.0); put(X,W('rule',3)+.18,snap(),.3)
put(X,W('votes',1)+.1,boom(110,45,.6),.6)
for k in range(8): put(X,W('votes',4)+k*.09,tick(500+rs.randint(200)),.18,rs.uniform(-.7,.7))
for k in range(4): put(X,W('no',4)-.25+k*.17,tick(420+k*60),.4)
put(X,W('no',4)+.3,boom(120,40,.8),.6)
t=T(S('end')-S('real')); rn=flt(rs.randn(len(t)),[1200,7000],'band')*np.minimum(1,t/.15)*np.minimum(1,(t[-1]-t)/.15); put(X,S('real')-.1,rn,.035)
for k in range(5): put(X,W('fake',2)+k*.13,tick(330+k*35),.36,(-1)**k*.3)
n=len(L['end']['words'])
for k in range(4): put(X,W('end',n-3)-.1+k*.12,tick(380+k*50),.42)
yk=W('end',n-1)+.35; put(X,yk,snap(),.9); put(X,yk,boom(140,30,1.2),1.1)
ir=np.exp(-T(2.0)*3.2)[:,None]*rs.randn(2*SR,2); ir/=np.sqrt((ir**2).sum(0)); wet=np.stack([fftconvolve(M[:,k]+.35*X[:,k],ir[:,k])[:len(M)] for k in(0,1)],1)
V,_=sf.read('voice.wav'); V=V[:N]; V=flt(V,85,'high'); V=V+.25*flt(V,[2200,6000],'band')
room=np.stack([fftconvolve(V,ir[:int(.5*SR),k]*.5)[:N] for k in(0,1)],1)
e=np.convolve(np.abs(V),np.ones(8820)/8820,'same'); duck=1-.58*np.clip(e/.03,0,1)
bed=(M[:N]+.30*wet[:N])*duck[:,None]*.27+X[:N]*(.12+.38*duck[:,None])
out=V[:,None]*1.25+room*.05+bed; out[-int(.25*SR):]*=np.linspace(1,0,int(.25*SR))[:,None]
v=np.abs(V)>.02; print('during speech: voice-bed dB',20*np.log10(np.sqrt((V[v]**2).mean())*1.25/np.sqrt((bed[v]**2).mean())))
rms=lambda x:20*np.log10(np.sqrt((x**2).mean())+1e-9); print('voice',rms(V*1.25),'bed',rms(bed),'peak',np.abs(out).max())
sf.write('mix.wav',np.tanh(out*1.1)*.9,SR)

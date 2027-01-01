import {spawn} from 'child_process';import {writeFileSync} from 'fs';import {mk,W,H} from './lib.mjs';import {frame,FPS,DUR} from './scenes.mjs'
const [,,mode,...a]=process.argv,cv=mk(),c=cv.getContext('2d')
if(mode==='stills'){const ts=a.slice(1).map(Number),n=Math.min(6,ts.length),r=Math.ceil(ts.length/n),s=.34,o=mk(Math.round(n*W*s),Math.round(r*H*s)),q=o.getContext('2d');ts.forEach((t,i)=>{frame(c,Math.round(t*FPS));q.drawImage(cv,(i%n)*W*s,(i/n|0)*H*s,W*s,H*s)});writeFileSync(a[0],o.toBuffer('image/png'))}
else{const[i,n,outf]=[+a[0],+a[1],a[2]],N=Math.round(DUR*FPS),f0=Math.floor(N*i/n),f1=Math.floor(N*(i+1)/n)
 const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgba','-s',`${W}x${H}`,'-r',FPS,'-i','-','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','18','-threads','2','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',outf],{stdio:['pipe','inherit','inherit']})
 for(let f=f0;f<f1;f++){frame(c,f);if(!ff.stdin.write(Buffer.from(cv.data())))await new Promise(r=>ff.stdin.once('drain',r))}
 ff.stdin.end();await new Promise(r=>ff.on('close',r))}

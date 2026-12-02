const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
function buildVoice(){
 const root=path.resolve(__dirname,'..'),native=path.join(root,'native'),bundle=path.join(native,'Live Annotation Dictation.app/Contents'),binary=path.join(bundle,'MacOS/live-annotation-dictation'),source=path.join(native,'voice-helper.swift'),plist=path.join(native,'voice-info.plist');
 if(fs.existsSync(binary)&&fs.statSync(binary).mtimeMs>Math.max(fs.statSync(source).mtimeMs,fs.statSync(plist).mtimeMs))return binary;
 fs.mkdirSync(path.dirname(binary),{recursive:true});fs.copyFileSync(plist,path.join(bundle,'Info.plist'));
 const sdk=execFileSync('/usr/bin/xcrun',['--sdk','macosx','--show-sdk-version'],{encoding:'utf8'});
 const features=Number.parseInt(sdk,10)>=26?['-D','ENABLE_SPEECH_ANALYZER']:[];
 const target=process.arch==='arm64'?'arm64':'x86_64';
 const candidate=binary+'.'+process.pid;
 try{
  execFileSync('/usr/bin/xcrun',['--sdk','macosx','swiftc','-swift-version','5','-target',target+'-apple-macos13.0',...features,source,'-o',candidate,'-framework','Speech','-framework','AVFoundation','-Xlinker','-sectcreate','-Xlinker','__TEXT','-Xlinker','__info_plist','-Xlinker',plist],{stdio:'inherit'});
  fs.renameSync(candidate,binary);
 }finally{fs.rmSync(candidate,{force:true})}
 return binary;
}
module.exports={buildVoice};if(require.main===module)buildVoice();

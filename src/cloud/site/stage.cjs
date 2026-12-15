const fs=require("node:fs")
const html=fs.readFileSync("../../../outputs/Honu-Lab.html")
if(!html.includes("Honu Lab")||!html.includes("honu-lab.pages.dev")||html.length>=25*1024*1024) throw Error("Invalid build")
fs.mkdirSync("dist",{recursive:true})
const files={
 "index.html":html,
 "_headers":"/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: SAMEORIGIN\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n",
 "_worker.js":fs.readFileSync('worker.js'),
 "_routes.json":JSON.stringify({version:1,include:["/api/*"],exclude:[]})
}
for(const [name,data] of Object.entries(files))fs.writeFileSync("dist/"+name,data)
for(const name of fs.readdirSync("dist"))if(!Object.hasOwn(files,name))throw Error("Unexpected file")
console.log("Honu Lab public files:",Object.keys(files))

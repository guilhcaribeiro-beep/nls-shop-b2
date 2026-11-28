// Executar com port-forward do Grafana (13000) e da loja (13847).
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const wait = ms => new Promise(done => setTimeout(done, ms));
const k = (...args) => execFileSync('kubectl', ['--context', 'kind-nls-b2', ...args], {encoding:'utf8'}).trim();
const base = 'http://127.0.0.1:13000';
async function main() {
  fs.mkdirSync('evidencias', {recursive:true});
  const password = fs.readFileSync('.env','utf8').match(/^GRAFANA_PASSWORD=(.+)$/m)[1].trim();
  const browser = await chromium.launch({executablePath:process.env.NLS_BROWSER, args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:1600,height:1040}, deviceScaleFactor:1});
    for (const [file, cmds] of [
      ['01-cluster',[['config','current-context'],['get','nodes','-o','wide'],['-n','nls-b2','get','pods','-o','wide']]],
      ['02-deployment',[['-n','nls-b2','get','deploy','-o','wide'],['-n','nls-b2','get','svc,pvc'],['-n','nls-b2','rollout','status','deploy/shop']]]
    ]) {
      const output = cmds.map(args => '$ kubectl --context kind-nls-b2 '+args.join(' ')+'\n'+k(...args)).join('\n\n');
      fs.writeFileSync('evidencias/'+file+'.txt',output+'\n');
      await page.setContent('<body style="background:#17202c;color:#ebf2fa;padding:32px"><pre style="font:18px/1.7 monospace"></pre></body>');
      await page.locator('pre').evaluate((el,s)=>el.textContent=s,output);
      await page.screenshot({path:'evidencias/'+file+'.png'});
    }
    const login = await page.request.post(base+'/login',{data:{user:'admin',password}});
    if (!login.ok()) throw Error('Login Grafana: '+login.status());
    const q = async expr => {
      const response = await page.request.get(base+'/api/datasources/proxy/uid/prometheus/api/v1/query',{params:{query:expr}});
      return (await response.json()).data?.result || [];
    };
    let ready = false;
    for(let i=0;i<60;i++){
      for(let n=0;n<4;n++) await fetch('http://127.0.0.1:13847/api/health');
      const up = await q('up{job="nls-shop"}');
      const cpu = await q('rate(container_cpu_usage_seconds_total{image!="",container!="POD"}[1m])');
      if(i>=12 && up[0]?.value[1]==='1' && cpu.length) {ready=true; break;}
      await wait(5000);
    }
    if(!ready) throw Error('Aguardando séries reais de CPU e disponibilidade');
    await page.goto(base+'/d/nls-shop/nls-shop?orgId=1&from=now-5m&to=now&refresh=10s&kiosk');
    await page.getByText('Disponibilidade da loja',{exact:true}).waitFor();
    await page.waitForTimeout(5000);
    await page.screenshot({path:'evidencias/03-grafana.png'});
  } finally { await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1});

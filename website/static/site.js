const $=selector=>document.querySelector(selector)
const menu=$('#menu'), nav=$('#nav'), toast=$('#toast')
function toggleMenu(open){
  menu.setAttribute('aria-expanded',String(open))
  nav.classList.toggle('open',open)
}
menu.onclick=()=>toggleMenu(!nav.classList.contains('open'))
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggleMenu(false)})
const dialog=$('#find'), search=dialog.querySelector('input'), hits=$('#hits')
function showSearch(){
  if(dialog.open)return
  search.value=''
  renderResults()
  dialog.showModal()
  search.focus()
}
function renderResults(){
  const words=search.value.toLowerCase().trim().split(/\s+/)
  const scores=docsIndex.map(s=>{
    const title=(s.name+' '+s.title).toLowerCase()
    const score=words.reduce((n,w)=>n+(title.includes(w)?3:s.keywords.toLowerCase().includes(w)?1:-100),0)
    return {...s,score}
  }).filter(s=>s.score>0).sort((a,b)=>b.score-a.score)
  hits.replaceChildren()
  for(const s of scores.slice(0,12)){
    const a=document.createElement('a'), label=document.createElement('small')
    a.href=s.href
    label.textContent=s.name
    a.append(label,s.title)
    a.onclick=()=>dialog.close()
    hits.append(a)
  }
  if(!hits.children.length)hits.textContent='No matching sections. Try “install” or “API”.'
}
$('.search').onclick=showSearch
search.oninput=renderResults
dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
dialog.onkeydown=e=>{
  const current=[...hits.children].indexOf(document.activeElement)
  if(e.key==='Enter'&&search===document.activeElement){
    e.preventDefault()
    hits.firstElementChild?.click()
  }else if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault()
    const next=current+(e.key==='ArrowDown'?1:-1)
    ;(hits.children[next]||search).focus()
  }
}
const calculator=$('#calculator')
document.addEventListener('keydown',e=>{
  if(calculator && !dialog.open && e.target===document.body && !e.altKey && !e.metaKey && !e.ctrlKey &&
    (/^[0-9.,+*/%xXhHcC=-]$/.test(e.key)||['Enter','Backspace','Delete','F9'].includes(e.key))){
    e.preventDefault()
    calculator.focus()
    calculator.contentDocument.dispatchEvent(new KeyboardEvent('keydown',{key:e.key}))
    return
  }
  if(e.key==='Escape')toggleMenu(false)
  if((e.key==='/'&&!['INPUT','TEXTAREA'].includes(e.target.tagName))||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')){
    e.preventDefault();showSearch()
  }
})
let toastTimer
function announce(message){
  clearTimeout(toastTimer)
  toast.textContent=message
  toastTimer=setTimeout(()=>toast.textContent='',2200)
}
document.querySelectorAll('.copy').forEach(button=>button.onclick=async()=>{
  const value=button.closest('.snippet,.install-line')?.querySelector('code').textContent??$('#editor').value
  try{
    await navigator.clipboard.writeText(value)
  }catch{
    const input=document.createElement('textarea')
    input.value=value
    document.body.append(input)
    input.select()
    const ok=document.execCommand('copy')
    input.remove()
    if(!ok)return announce('Select the code and copy it manually.')
  }
  announce('Code copied')
  const use=button.querySelector('use')
  use.setAttribute('href','#ico-done')
  setTimeout(()=>use.setAttribute('href','#ico-copy'),1300)
})
function highlight(paint,code){
  let last=0
  paint.replaceChildren()
  for(const match of code.matchAll(/#[^\n]*|"(?:[^"\\]|\\.)*"|@[a-zA-Z_]\w*|\b(?:for|if|else|while|return|true|false|null)\b|\b\w+(?=\()|\b\d+(?:\.\d+)?\b|:[ivdf]\b/g)){
    const t=match[0],s=document.createElement('span')
    s.className=t.startsWith('#')?'comment':t.startsWith('"')?'string':t.startsWith('@')?'kernel':/^[\d:]/.test(t)?'number':code[match.index+t.length]==='('?'fn':'kw'
    s.textContent=t
    paint.append(code.slice(last,match.index),s)
    last=match.index+t.length
  }
  paint.append(code.slice(last))
}
const source=$('.calc-code code')
if(source)highlight(source,source.textContent)
const editor=$('#editor')
if(editor)setupEditor()
function setupEditor(){
  const paint=$('#paint'), lines=$('#lines'), result=$('#result'), status=$('#status')
  const example=$('#example'),run=$('#run')
  let worker,timer
  function align(){
    paint.style.transform='translate('+-editor.scrollLeft+'px,'+-editor.scrollTop+'px)'
    lines.style.transform='translateY('+-editor.scrollTop+'px)'
  }
  function redraw(){
    const code=editor.value
    highlight(paint,code+'\n')
    lines.textContent=code.split('\n').map((_,i)=>i+1).join('\n')
    align()
  }
  function stop(){
    clearTimeout(timer)
    if(worker)worker.terminate()
    worker=null
    run.disabled=false
  }
  function finish({error,output,bytes}){
    stop()
    result.classList.toggle('error',!!error)
    result.textContent=error||output
    status.textContent=error?'Run failed':bytes?'WebAssembly · '+bytes+' bytes':'Host only'
  }
  function execute(){
    stop()
    run.disabled=true
    result.classList.remove('error')
    result.textContent='Compiling…'
    status.textContent=''
    try{
      worker=new Worker('worker.js')
      timer=setTimeout(()=>finish({error:'Worker failed to start. Retry or use the local CLI.'}),15000)
      worker.onmessage=e=>{
        if(e.data.ready){
          clearTimeout(timer)
          timer=setTimeout(()=>finish({error:'Time limit exceeded (2 seconds).'}),2000)
          worker.postMessage(editor.value)
        }else finish(e.data)
      }
      worker.onerror=()=>finish({error:'Cannot start the compiler. Check your browser settings or use the CLI.'})
    }catch(e){finish({error:e.message})}
  }
  function reset(){
    editor.value=examples[example.selectedIndex].code
    editor.scrollTop=editor.scrollLeft=0
    redraw()
    execute()
  }
  editor.oninput=()=>{
    stop();redraw()
    result.textContent='Run to see output'
    result.classList.remove('error')
    status.textContent='Edited'
  }
  editor.onscroll=align
  editor.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();execute()}}
  run.onclick=execute
  example.onchange=reset
  $('#reset').onclick=reset
  reset()
}

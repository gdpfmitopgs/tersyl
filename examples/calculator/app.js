'use strict'
// calculator.tyl was compiled by Tersyl 0.1.0. The module is embedded for offline use.
const bytes = Uint8Array.from(atob('WASM_BYTES'), c => c.charCodeAt(0))
const math = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
function evaluate(values, ops) {
  // Tersyl vectors begin with a 32-bit length word, then little-endian data.
  const mem = new DataView(math.$memory.buffer)
  const offset = 4 + values.length * 8
  mem.setUint32(0, values.length, true)
  values.forEach((v,i) => mem.setFloat64(4+i*8,v,true))
  mem.setUint32(offset,ops.length,true)
  ops.forEach((op,i) => mem.setInt32(offset+4+i*4,op,true))
  return math.calculate(0,offset)
}
const $=id=>document.getElementById(id)
const operators=['','+','-','*','/'], signs=['','+','−','×','÷']
const keys = [...document.querySelectorAll('[data-key]')]
const historyRows=[]
let values, ops, labels, entry, finished, pending, expression, problem, percentLabel, repeat

function clearState(){
  values=[]; ops=[]; labels=[]; entry='0'; expression=''; percentLabel=''
  finished=false; pending=false; problem=''; repeat=null
}
function format(n){
  return String(Number(n.toPrecision(12)))
}
function label(){
  return percentLabel || entry
}
function partial(){
  return labels.map((v,i)=>v+' '+signs[ops[i]]+' ').join('')
}
function current(){
  return pending?values.at(-1):Number(entry)
}
function fail(message){
  expression=partial()+label()
  problem=message
}
function proceed(op){
  if(pending){
    ops[ops.length-1]=op
    return
  }
  if(ops.length>=256){notify('Press = to finish this expression');return}
  if(finished){finished=false;expression='';repeat=null}
  values.push(Number(entry))
  labels.push(label())
  ops.push(op)
  percentLabel=''
  pending=true
}
function solve(){
  if(finished && repeat){
    const {op,rhs}=repeat
    proceed(op)
    entry=rhs
    pending=false
  }
  if(!ops.length)return
  if(pending){entry=String(values.at(-1));pending=false}
  const nums=values.concat(Number(entry))
  if(ops.some((op,i)=>op===4&&nums[i+1]===0)){fail('Cannot divide by zero');return}
  const value=evaluate(nums,ops)
  if(!Number.isFinite(value)){fail('Number out of range');return}
  expression=partial()+label()+' ='
  repeat={op:ops.at(-1),rhs:entry}
  entry=format(value)
  historyRows.unshift({expression,entry})
  if(historyRows.length>50)historyRows.pop()
  finished=true;values=[];labels=[];ops=[];percentLabel=''
}
function act(key){
  if(key==='clear'){clearState();return}
  if(problem){
    if(key==='back'){problem='';entry='0';percentLabel='';expression='';return}
    if(!/^[0-9.]$/.test(key))return
    clearState()
  }
  if(/^[0-9.]$/.test(key)){
    if(finished)clearState()
    if(pending || percentLabel){entry='0';pending=false;percentLabel=''}
    if(key==='.'){if(!entry.includes('.'))entry+='.';return}
    if(entry.replace(/[-.]/g,'').length>=12){notify('12-digit input limit');return}
    if(entry==='0'||entry==='-0')entry=entry.slice(0,-1)
    entry+=key
  }else if(key==='back'){
    if(finished){clearState();return}
    if(pending){
      ops.pop()
      entry=String(values.pop())
      labels.pop();pending=false
    }else{
      entry=entry.includes('e')||percentLabel?'0':entry.slice(0,-1)
      if(!entry||entry==='-')entry='0'
      percentLabel=''
    }
  }else if(key==='sign'){
    if(pending){entry='0';pending=false}
    if(finished){finished=false;repeat=null;expression=''}
    entry=entry==='-0'?'0':entry==='0'?'-0':format(math.negate(Number(entry)))
    percentLabel=''
  }else if(key==='%'){
    if(pending)return
    const op=ops.at(-1)||0
    const base=values.length?evaluate(values,ops.slice(0,-1)):0
    const n=math.percent(base,op,Number(entry))
    if(!Number.isFinite(n)){fail('Number out of range');return}
    percentLabel=label()+'%'
    entry=format(n)
    if(!ops.length){expression=percentLabel+' =';finished=true;repeat=null;percentLabel=''}
  }else if(key==='=')solve()
  else if(operators.indexOf(key)>0)proceed(operators.indexOf(key))
}

// The seven segments are ordered top, upper right, lower right, bottom,
// lower left, upper left, middle.
const glyphs={'0':63,'1':6,'2':91,'3':79,'4':102,'5':109,'6':125,'7':7,'8':127,'9':111,'-':64}
const paths=['M3 1H17L14 4H6Z','M18 2V16L16 18L15 16V5Z','M16 20L18 22V36L15 33V22Z','M3 37L6 34H14L17 37Z','M2 22L4 20L5 22V33L2 36Z','M2 2L5 5V16L4 18L2 16Z','M3 19L6 17.5H14L17 19L14 20.5H6Z']
function draw(text){
  $('output').textContent=text
  const count=text.replace('.','').length
  const useSegments=/^-?\d+\.?\d*$/.test(text)&&count<=12
  $('output').classList.toggle('sr',useSegments)
  $('digits').hidden=!useSegments
  if(!useSegments)return
  let draw='',pos=12-count
  const chars=text.replace('.','').padStart(12)
  for(let i=0;i<12;i++){
    const mask=glyphs[chars[i]]||0
    draw+='<g transform="translate('+(i*24+2)+' 3) skewX(-3)">'
    for(let j=0;j<7;j++)draw+='<path opacity="'+(mask&(1<<j)?1:0.044)+'" d="'+paths[j]+'"/>'
    draw+='<circle cx="21" cy="35" r="1.85" opacity="'+(text.includes('.')&&i===pos+text.indexOf('.')-1?1:.044)+'"/></g>'
  }
  $('digits').innerHTML='<svg viewBox="0 0 288 44">'+draw+'</svg>'
}
function render(){
  const text=problem||(pending?String(current()):entry)
  $('expression').textContent=problem||finished?expression:partial()+percentLabel
  $('expression').scrollLeft=$('expression').scrollWidth
  draw(text)
  keys.forEach(b=>b.classList.toggle('active',pending&&operators.indexOf(b.dataset.key)===ops.at(-1)))
}
let timer
function notify(msg){
  clearTimeout(timer)
  $('notice').textContent=msg
  timer=setTimeout(()=>$('notice').textContent='',1600)
}
function press(key){
  act(key);render()
}
keys.forEach(b=>{b.onclick=()=>press(b.dataset.key)})
function closeHistory(){
  $('panel').hidden=true;$('face').inert=false;$('history').focus()
}
function showHistory(){
  $('items').replaceChildren()
  if(!historyRows.length){
    const empty=document.createElement('p')
    empty.textContent='No calculations yet. Press equals to save a result here.'
    $('items').append(empty)
  }
  historyRows.forEach(row=>{
    const button=document.createElement('button'),a=document.createElement('small'),b=document.createElement('strong')
    a.textContent=row.expression;b.textContent=row.entry
    button.title='Use this result'
    button.append(a,b)
    button.onclick=()=>{
      if(!pending)clearState()
      entry=row.entry;pending=false;percentLabel=''
      if(!ops.length){finished=true;expression=row.expression}
      closeHistory();render()
    }
    $('items').append(button)
  })
  $('wipe').hidden=!historyRows.length
  $('face').inert=true;$('panel').hidden=false;$('close').focus()
}
$('history').onclick=showHistory
$('close').onclick=closeHistory
$('wipe').onclick=()=>{historyRows.length=0;showHistory()}
$('copy').onclick=async()=>{
  if(problem){notify('Enter a new calculation');return}
  const text=$('output').textContent
  try{await navigator.clipboard.writeText(text)}
  catch{
    const input=document.createElement('textarea')
    input.value=text;document.body.append(input);input.select()
    const copied=document.execCommand('copy')
    input.remove()
    if(!copied){notify('Clipboard unavailable');return}
  }
  notify('Copied '+text)
}
document.addEventListener('keydown',event=>{
  if(event.ctrlKey||event.altKey||event.metaKey)return
  const k=event.key
  if(!$('panel').hidden){
    if(k==='Escape'||k.toLowerCase()==='h')closeHistory()
    return
  }
  if(k.toLowerCase()==='h'){showHistory();return}
  if(k==='Enter'&&document.activeElement.tagName==='BUTTON'&&document.activeElement.matches(':focus-visible'))return
  const action=({Backspace:'back',Delete:'clear',Escape:'clear',Enter:'=',F9:'sign',x:'*',X:'*',',':'.',c:'clear',C:'clear'})[k]||k
  const button=keys.find(b=>b.dataset.key===action)
  if(!button)return
  event.preventDefault()
  if(document.activeElement.tagName==='BUTTON')document.activeElement.blur()
  button.classList.add('pressed')
  setTimeout(()=>button.classList.remove('pressed'),100)
  press(action)
})
clearState();render()

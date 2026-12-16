/* Artifact frame behaviour (adapted from the artifact-layout kit v1), inlined by ArtifactLayout.astro.
   Reads <script type="application/json" id="al-config">. Tab panels = the top-level Sections the nav links to.
   Without JS: nav links are a plain table of contents, every section shows in order, tools stay hidden. */
(function(){
  var root=document.documentElement, C={};
  try{ C=JSON.parse((document.getElementById('al-config')||{}).textContent||'{}'); }catch(e){}
  var KEY=C.key||'al';
  var get=function(k){ try{ return localStorage.getItem(KEY+':'+k); }catch(e){ return null; } };
  var put=function(k,v){ try{ if(v==null) localStorage.removeItem(KEY+':'+k); else localStorage.setItem(KEY+':'+k,v); }catch(e){} };
  var $=function(s,el){ return (el||document).querySelector(s); };
  var $$=function(s,el){ return [].slice.call((el||document).querySelectorAll(s)); };
  var tools=$('.al-tools'); if(tools) tools.hidden=false;

  /* ---- theme: system -> light -> dark (the early <head> script applies the stored mode) ---- */
  var tb=$('#al-theme');
  if(tb){
    var MODES=['system','light','dark'], NAME={system:'Theo hệ thống',light:'Sáng',dark:'Tối'};
    var cur=function(){ var t=root.getAttribute('data-theme'); return t==='light'||t==='dark'?t:'system'; };
    var paint=function(m){
      $$('[data-mode-icon]',tb).forEach(function(i){ i.hidden=i.getAttribute('data-mode-icon')!==m; });
      var v=$('.al-tv',tb); if(v) v.textContent=NAME[m];
      var lab='Giao diện: '+NAME[m]+'. Bấm để chuyển sang '+NAME[MODES[(MODES.indexOf(m)+1)%MODES.length]];
      tb.title=lab; tb.setAttribute('aria-label',lab);
    };
    paint(cur());
    tb.addEventListener('click',function(){
      var m=MODES[(MODES.indexOf(cur())+1)%MODES.length];
      if(m==='system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme',m);
      put('theme',m==='system'?null:m);
      paint(m);
    });
  }

  /* ---- scroll to top ---- */
  var top=$('#al-top');
  if(top){
    top.hidden=false;
    var lim=C.scrollTopAt||480, ticking=false;
    var upd=function(){ ticking=false; top.classList.toggle('show',window.scrollY>lim); };
    window.addEventListener('scroll',function(){ if(!ticking){ ticking=true; requestAnimationFrame(upd); } },{passive:true});
    upd();
    top.addEventListener('click',function(){
      var rm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({top:0,behavior:rm?'auto':'smooth'});
    });
  }

  /* ---- tabs: nav links -> tablist ---- */
  var nav=$('.al-nav'), list=$('.al-tabs'), main=$('.al-main');
  var ids=[], panels={}, tabs={}, current=null;
  var tabbed=!!(list&&main&&main.getAttribute('data-layout')==='tabs');
  if(tabbed){
    $$('a[href^="#"]',list).forEach(function(a){
      var id=a.getAttribute('href').slice(1), p=document.getElementById(id);
      if(!p) return;
      var b=document.createElement('button');
      b.type='button'; b.id='al-tab-'+id; b.innerHTML=a.innerHTML; b.className=a.className; if(a.getAttribute('style')) b.setAttribute('style',a.getAttribute('style'));
      b.setAttribute('role','tab'); b.setAttribute('aria-controls',id); b.setAttribute('aria-selected','false'); b.tabIndex=-1;
      p.classList.add('al-tab'); p.setAttribute('role','tabpanel'); p.setAttribute('aria-labelledby',b.id); p.tabIndex=-1;
      ids.push(id); panels[id]=p; tabs[id]=b;
    });
    if(ids.length){
      list.textContent=''; ids.forEach(function(id){ list.appendChild(tabs[id]); });
      list.setAttribute('role','tablist'); main.classList.add('al-tabbed');
    } else tabbed=false;
  }
  var scope=function(){ return tabbed?panels[current]:main||document.body; };
  function show(id){
    ids.forEach(function(k){ var on=k===id; panels[k].hidden=!on; tabs[k].setAttribute('aria-selected',on?'true':'false'); tabs[k].tabIndex=on?0:-1; });
    current=id; put('tab',id);
    var b=tabs[id], l=b.offsetLeft, r=l+b.offsetWidth;
    if(l<list.scrollLeft) list.scrollLeft=l-12; else if(r>list.scrollLeft+list.clientWidth) list.scrollLeft=r-list.clientWidth+12;
    setToc(false);
  }
  function navH(){ return nav?nav.getBoundingClientRect().height:0; }
  function reveal(el){
    for(var d=el.closest('details'); d; d=d.parentElement&&d.parentElement.closest('details')) d.open=true;
    var y=el.getBoundingClientRect().top;
    if(panels[el.id]){ if(y<navH()) window.scrollBy(0,y-navH()); }
    else window.scrollBy(0,y-navH()-12);
  }
  function panelOf(el){ for(var i=0;i<ids.length;i++) if(panels[ids[i]].contains(el)) return ids[i]; return null; }
  function fromHash(){
    var el=null; try{ el=document.getElementById(decodeURIComponent(location.hash.slice(1))); }catch(e){}
    if(!el) return false;
    if(tabbed){ var p=panelOf(el); if(!p) return false; show(p); }
    reveal(el); return true;
  }
  if(tabbed){
    if(!fromHash()){ var s=get('tab'); show(panels[s]?s:ids[0]); }
    list.addEventListener('click',function(e){
      var b=e.target.closest('[role="tab"]'); if(!b) return;
      var id=b.getAttribute('aria-controls');
      if(location.hash==='#'+id){ show(id); reveal(panels[id]); } else location.hash=id;
    });
    list.addEventListener('keydown',function(e){
      var i=ids.indexOf(current), n=null;
      if(e.key==='ArrowRight') n=(i+1)%ids.length; else if(e.key==='ArrowLeft') n=(i-1+ids.length)%ids.length;
      else if(e.key==='Home') n=0; else if(e.key==='End') n=ids.length-1;
      if(n===null) return; e.preventDefault(); location.hash=ids[n]; tabs[ids[n]].focus();
    });
  } else fromHash();
  window.addEventListener('hashchange',fromHash);
  document.addEventListener('click',function(e){ /* same hash: hashchange does not fire */
    var a=e.target.closest('a[href^="#"]');
    if(a&&!a.closest('.al-tabs')&&a.getAttribute('href')===location.hash){ e.preventDefault(); fromHash(); }
  });

  /* ---- expand / collapse all (current tab, or the whole page) ---- */
  [['#al-expand',true],['#al-collapse',false]].forEach(function(x){
    var b=$(x[0]); if(b) b.addEventListener('click',function(){ $$('details',scope()).forEach(function(d){ d.open=x[1]; }); });
  });

  /* ---- table of contents: linkable blocks (Card, Ticket, Section) of the current scope ---- */
  var tocBtn=$('#al-toc-btn'), toc=$('#al-toc'), depth=C.tocDepth||2, ITEM='details[id],article[id],section[id]';
  function title(el){ var h=el.querySelector('summary h3, h2, h3'); return (h||el).textContent.trim(); }
  function build(){
    var sc=scope(), ol=$('ol',toc), all=$$(ITEM,sc).filter(function(el){ return el!==sc; });
    var parentOf=function(el){ var a=el.parentElement&&el.parentElement.closest(ITEM); return a&&a!==sc&&sc.contains(a)?a:null; };
    $('.al-toc-h',toc).textContent='Mục lục'+(tabbed?' · '+tabs[current].textContent:'');
    ol.textContent='';
    (function add(into,parent,lv){
      all.filter(function(d){ return parentOf(d)===parent; }).forEach(function(d){
        var li=document.createElement('li'), a=document.createElement('a');
        a.href='#'+d.id; a.textContent=title(d); li.appendChild(a); into.appendChild(li);
        var ic=d.querySelector(':scope > h2 > .mk-icw, :scope > summary > h2 > .mk-icw'); if(ic) a.insertBefore(ic.cloneNode(true),a.firstChild);
        if(lv<depth){ var sub=document.createElement('ol'); add(sub,d,lv+1); if(sub.children.length) li.appendChild(sub); }
      });
    })(ol,null,1);
  }
  function setToc(open,back){
    if(!toc||!tocBtn) return;
    toc.hidden=!open; tocBtn.setAttribute('aria-expanded',open?'true':'false');
    if(open){ build(); var f=$('a',toc); if(f) f.focus({preventScroll:true}); } else if(back) tocBtn.focus();
  }
  if(toc&&tocBtn){
    tocBtn.addEventListener('click',function(){ setToc(toc.hidden); });
    toc.addEventListener('click',function(e){ if(e.target.closest('a')) setToc(false); });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&!toc.hidden) setToc(false,true); });
    document.addEventListener('click',function(e){ if(!toc.hidden&&!toc.contains(e.target)&&!tocBtn.contains(e.target)) setToc(false); });
  }
})();

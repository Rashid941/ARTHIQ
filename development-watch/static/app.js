(() => {
  "use strict";
  const $ = (s, p=document) => p.querySelector(s);
  const palette = {Backend:"#46e9e2",Android:"#fa4ea8",Web:"#9d72ff","AI/ML":"#f9dc4b"};
  let startedAt = 0, lastSnapshot = null, busy = false, timer = null;
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const stamp = v => { const d=new Date(v); return Number.isNaN(d.getTime())?"—":new Intl.DateTimeFormat(undefined,{hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(d); };
  const shortTime = v => { const d=new Date(v); return Number.isNaN(d.getTime())?"time unavailable":new Intl.DateTimeFormat(undefined,{month:"short",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(d); };
  const ago = v => { const d=new Date(v); if(Number.isNaN(d.getTime()))return "time unavailable"; const s=Math.max(0,Math.floor((Date.now()-d.getTime())/1000)); return s<60?s+"s":s<3600?Math.floor(s/60)+"m":Math.floor(s/3600)+"h"; };
  const clean = v => String(v||"");
  function uptime(){
    if(!startedAt)return "00:00:00";
    let s=Math.max(0,Math.floor((Date.now()-startedAt)/1000));
    const h=String(Math.floor(s/3600)).padStart(2,"0"); s%=3600;
    return h+":"+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
  }
  function renderTrack(areas){
    const host=$("#race-lanes"); host.replaceChildren();
    areas.forEach((area,i)=>{
      const row=el("div","lane"); row.style.setProperty("--lane",palette[area.name]||"#a1a1ae");
      const title=el("div","lane-id"); title.append(el("span","lane-number","0"+(i+1)),el("strong","lane-title",area.name.toUpperCase()));
      const run=el("div","lane-run"); run.setAttribute("aria-hidden","true");
      const state=el("div","lane-state"); state.append(el("b","",area.files+" CODE FILES"),el("br"),el("span","",area.status.toUpperCase()));
      row.append(title,run,state); host.append(row);
    });
  }
  function renderCards(areas){
    const host=$("#sector-cards"); host.replaceChildren();
    areas.forEach((area,i)=>{
      const card=el("article","sector-card"); card.style.setProperty("--accent",palette[area.name]||"#a1a1ae");
      const head=el("div","sector-head"); head.append(el("span","sector-rank","SECTOR 0"+(i+1)),el("i","sector-pip"));
      const bottom=el("div","sector-bottom"), files=el("div","sector-files");
      files.append(el("b","",String(area.files)),document.createTextNode(" CODE FILES"));
      bottom.append(files,el("div","sector-state",area.status.toUpperCase()));
      card.append(head,el("div","sector-name",area.name.toUpperCase()),el("div","sector-path",area.path),bottom);
      host.append(card);
    });
  }
  function renderFeed(items){
    const host=$("#activity-list"); host.replaceChildren();
    const shown=items.slice(0,5);
    if(!shown.length){host.append(el("div","empty","NO LOCAL EVENTS OBSERVED YET. FILE CHANGES WILL APPEAR WHILE THIS WATCH IS RUNNING."));return;}
    shown.forEach(item=>{
      const row=el("div","feed-item"), dot=el("i","feed-dot "+(item.kind||""));
      const copy=el("div","feed-copy");
      let title="FILE CHANGED";
      if(item.kind==="commit")title="COMMIT / "+(item.hash||"LOCAL");
      else if(item.kind==="commit_observed")title="COMMIT OBSERVED";
      else if(item.kind==="branch_changed")title="BRANCH CHANGED";
      else if(item.kind==="file_staged")title="FILE STAGED";
      else if(item.kind==="staged_status_changed")title="STAGED CHANGE UPDATED";
      else if(item.kind==="staged_state_cleared")title="STAGED STATE CLEARED";
      else if(item.kind==="remote_ref_created")title="REMOTE REF CREATED";
      else if(item.kind==="remote_ref_updated")title="REMOTE REF UPDATED";
      else if(item.kind==="remote_ref_removed")title="REMOTE REF REMOVED";
      else if(item.kind==="file_added")title="FILE ADDED";
      else if(item.kind==="file_removed")title="FILE REMOVED";
      copy.append(el("strong","",title),el("small","",item.kind==="commit"?(item.author+" / "+item.path):item.path));
      row.append(dot,copy,el("div","feed-time",ago(item.at))); host.append(row);
    });
  }
  function renderMilestones(rows){
    const host=$("#milestones"); host.replaceChildren();
    if(!rows.length){host.append(el("div","milestone","No project milestones detected"));return;}
    rows.forEach(item=>{
      const card=el("div","milestone");
      if(/planned/i.test(item.status))card.classList.add("planned");
      if(/pending/i.test(item.status))card.classList.add("pending");
      card.append(el("strong","",item.name),el("span","",item.status.toUpperCase())); host.append(card);
    });
  }
  function renderBuilds(rows){
    const host=$("#build-list"); host.replaceChildren();
    rows.forEach(item=>{
      const row=el("div","build-row"), run=item.last;
      const status=run?run.status.toUpperCase().replace("_"," "):item.available?"NOT RUN":"UNAVAILABLE";
      const state=el("span","build-state "+(run?run.status:""),status);
      const button=el("button","run-btn",item.available?(item.kind==="Build"?"RUN BUILD":"RUN TEST"):"N/A");
      button.disabled=!item.available||busy; button.type="button";
      button.addEventListener("click",()=>runCheck(item,button));
      row.append(el("strong","",item.label),state,button);
      if(run&&run.output&&run.status!=="passed"){
        const details=el("details","build-output"), summary=el("summary","","LATEST OUTPUT");
        details.append(summary,el("pre","",run.output)); host.append(row,details);
      }else host.append(row);
    });
  }
  function renderChart(snapshot){
    const host=$("#history-chart"); host.replaceChildren();
    const commits=snapshot.git.commit_days||{}, files=snapshot.file_history||{};
    const days=[]; const today=new Date(); today.setHours(0,0,0,0);
    for(let i=13;i>=0;i--){const d=new Date(today);d.setDate(today.getDate()-i);days.push(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"));}
    const remote=snapshot.remote_history||{};
    const max=Math.max(1,...days.map(d=>Math.max(Number(commits[d]||0),Number(files[d]||0),Number(remote[d]||0))));
    days.forEach(day=>{
      const group=el("div","bar-group");
      const f=el("i","bar"); f.style.height=(Number(files[day]||0)/max*100)+"%"; if(!Number(files[day]||0))f.classList.add("no-data");
      const c=el("i","bar commit"); c.style.height=(Number(commits[day]||0)/max*100)+"%"; if(!Number(commits[day]||0))c.classList.add("no-data");
      const p=el("i","bar push"); p.style.height=(Number(remote[day]||0)/max*100)+"%"; if(!Number(remote[day]||0))p.classList.add("no-data");
      group.title=day+" · "+(files[day]||0)+" file events · "+(commits[day]||0)+" commits · "+(remote[day]||0)+" remote ref changes";
      group.append(f,c,p); host.append(group);
    });
    $("#history-note").textContent=snapshot.git.commit_count?"LOCAL GIT + WATCHER":"NO COMMIT HISTORY";
  }
  function renderReleases(tags){
    const host=$("#release-list");host.replaceChildren();
    $("#tag-total").textContent=tags.length+" LOCAL TAG"+(tags.length===1?"":"S");
    if(!tags.length){host.append(el("div","empty","NO LOCAL RELEASE TAGS FOUND"));return;}
    tags.slice(0,6).forEach(t=>{const n=el("div","release-item");n.append(el("strong","",t.tag),el("small","",t.at?shortTime(t.at):"DATE UNAVAILABLE"));host.append(n);});
  }
  function renderGitChanges(changes){
    const host=$("#git-changes");host.replaceChildren();
    if(!changes.length){host.append(el("div","git-clean","WORKTREE CLEAN / NO UNCOMMITTED PATHS"));return;}
    changes.slice(0,3).forEach(item=>{
      const row=el("div","git-change");
      row.append(el("strong","",item.state),el("span","",item.path));host.append(row);
    });
    if(changes.length>3)host.append(el("div","git-more","+"+(changes.length-3)+" MORE GIT STATUS ENTRIES"));
  }
  function render(s){
    lastSnapshot=s; if(!startedAt)startedAt=new Date(s.watch.started).getTime();
    const g=s.git, hasActivity=s.events.length>0;
    $("#last-checked").textContent=stamp(s.captured);
    $("#uptime").textContent=uptime();
    $("#ticker-clock").textContent="LOCAL / "+stamp(s.captured);
    $("#poll-rate").textContent=String(s.watch.poll);
    $("#file-observed").textContent=s.watch.files.toLocaleString()+" FILES IN WATCH";
    $("#branch-chip").textContent="BRANCH / "+g.branch.toUpperCase();
    $("#branch-name").textContent=g.branch;
    $("#current-branch").textContent=g.branch;
    $("#commit-total").textContent=g.commit_count.toLocaleString();
    $("#status-code").textContent=g.commit_count?"LOCAL HISTORY DETECTED":"NO COMMIT BASELINE";
    $("#headline").innerHTML="SOURCE TREE<br><em>"+(hasActivity?"ACTIVITY LIVE":"ON AIR")+"</em><span class=\"headline-period\">.</span>";
    $("#headline-sub").textContent=g.commit_count
      ?g.status_entries+" Git status entries ("+g.staged_entries+" staged / "+g.unstaged_entries+" unstaged) · "+g.commit_count+" commits in local history."
      :"No commits are recorded yet. Local file changes are tracked from the moment this watcher starts.";
    $("#git-stamp").textContent=g.commit_count?"HISTORY":"LOCAL ONLY";
    $("#git-state").textContent=g.status_entries
      ?g.status_entries+" ENTRIES / "+g.staged_entries+" STAGED / "+g.unstaged_entries+" UNSTAGED"
      :g.commit_count?"CLEAN WORKTREE":"NO COMMITS";
    $("#remote-state").textContent=g.remotes.length?g.remotes.map(r=>r.name+" / "+r.host).join(", "):"NOT CONFIGURED";
    const pushState=$("#push-state"), remoteState=s.remote_state||"UNAVAILABLE";
    pushState.textContent=remoteState;
    pushState.classList.toggle("unavailable",remoteState!=="ACTIVE");
    pushState.classList.toggle("push-active",remoteState==="ACTIVE");
    $("#push-note").textContent=remoteState==="ACTIVE"
      ?"GitHub refs are checked read-only every 20s using configured Git credentials. A changed ref verifies remote synchronization, not who or which client caused it."
      :remoteState==="NO REMOTE"?"No Git remote is configured, so remote activity is not available yet."
      :remoteState==="NO GITHUB REMOTE"?"No GitHub remote is configured. Non-GitHub remotes are not polled."
      :"The GitHub remote could not be read. Check the URL, network, and saved Git credentials; PortWatch does not display credentials.";
    $("#activity-count").textContent=s.events.length+" RECENT EVENTS";
    $("#history-note").textContent=g.commit_count?"LOCAL GIT + WATCHER":"NO COMMIT HISTORY";
    renderTrack(s.areas);renderCards(s.areas);renderFeed(s.events);renderMilestones(s.milestones);renderBuilds(s.checks);renderChart(s);renderReleases(g.tags);renderGitChanges(g.status_changes||[]);
    const activityPieces=s.events.slice(0,6).map(x=>x.kind==="commit"?"COMMIT "+x.hash+" / "+x.path:x.kind.startsWith("remote_ref_")?"REMOTE UPDATE / "+x.path:x.kind.replace(/_/g," ").toUpperCase()+" / "+x.path);
    const checkPieces=(s.checks||[]).filter(x=>x.last).map(x=>x.label.toUpperCase()+" "+x.last.status.toUpperCase());
    const pieces=activityPieces.concat(checkPieces).slice(0,10);
    const ticker=pieces.length?pieces.join("     ◆     "):"NO FILE CHANGES OBSERVED SINCE WATCH START     ◆     NO COMMIT HISTORY AVAILABLE     ◆     "+remoteState;
    $("#ticker-content").textContent=ticker+"     ◆     "+ticker;
  }
  async function refresh(){
    try{
      const r=await fetch("/api/snapshot",{cache:"no-store",credentials:"same-origin"});
      if(!r.ok)throw new Error("Local dashboard session expired — reload the page.");
      render(await r.json());
    }catch(e){
      $("#status-code").textContent="FEED OFFLINE";
      $("#headline-sub").textContent=e.message;
    }
  }
  async function runCheck(item,button){
    if(busy)return;busy=true;button.textContent="RUNNING";button.disabled=true;
    document.querySelectorAll(".run-btn").forEach(b=>b.disabled=true);
    try{
      const r=await fetch("/api/check",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({suite:item.id})});
      const data=await r.json();if(!r.ok)throw new Error(data.error||"Check could not run.");
      await refresh();
    }catch(e){button.textContent="ERROR";$("#push-note").textContent=e.message;}
    finally{busy=false;if(lastSnapshot)renderBuilds(lastSnapshot.checks);}
  }
  refresh();timer=setInterval(refresh,5000);
  setInterval(()=>{$("#uptime").textContent=uptime();$("#ticker-clock").textContent="LOCAL / "+stamp(Date.now());},1000);
})();

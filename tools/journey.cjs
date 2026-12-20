  // Apply the two-journey strategy by stable source ID, before building marker indexes.
  function planJourney(steps, MK) {
    const byId = new Map(steps.map(s => [s.id, s]));
    const step = id => byId.get(id);
    const move = (id, after) => {
      const s = step(id);
      steps.splice(steps.indexOf(s), 1);
      steps.splice(steps.indexOf(step(after)) + 1, 0, s);
      delete s.travel; s.hand = true;   // placed by hand: build-journey.mjs keeps such a step whole
    };
    const revise = (id, title, ...text) => Object.assign(step(id), {title, text, hand: true});
    const advise = (id, note) => step(id).advice = note;
    const transfer = (from, to, ...markers) => {
      const s = step(from);
      s.m = s.m.filter(i => !markers.includes(i));
      if (markers.includes(s.card)) delete s.card;
      step(to).m.push(...markers);
    };
    for (const s of steps) {
      s.text = s.text.map(p => p.replace(/�+/g,' ').replace(/Scadu Atlus/g,'Scadu Altus'));
      s.title = s.title.replace(/Scadu Atlus/g,'Scadu Altus');
    }
    // Assert source identity before using fixed indices from the bundled marker catalogue.
    for (const [i,title] of [[3688,'Scadutree Fragment - Shadow Keep, Back Gate'],[4796,'Scadutree Fragment (Shadowpot Enemy Drop)'],[5893,"Ansbach's Set"]]) {
      if (MK.list[i]?.[4]!==title) throw Error('Marker catalogue changed at '+i);
    }
    const shadow = steps.splice(steps.indexOf(step('rm:d1-4')));
    steps.splice(steps.indexOf(step('rm:w43-39'))+1,0,...shadow);
    advise('rm:w43-39', "Defeat all three Nameless White Masks and invade Varré before killing Mohg. Use the Purifying Crystal Tear before Nihil.");
    advise('rm:d1-4', "Journey 1 · Rest at Cocoon of the Empyrean. With Starscourge Radahn and Mohg defeated, speak to Leda and touch the arm. Return to Gideon after the DLC.");
    revise('rm:w43-44', "Return to the Lands Between", "Leave the Realm of Shadow via the map. Visit Gideon before burning the Erdtree.", ...step('rm:w43-44').text.slice(3));
    advise('rm:d20-64', "Before leaving, exchange the Heart of Bayle for one spell. Record your choice for Journey 2. Check the three DLC remembrance coffins before spending your remaining duplications.");
    advise('rm:extra:1518', "Leyndell changes permanently after this fight. Check Bolt of Gransax, the Fortified Manor, the Sanctified Whetblade and both capital Seedbed Curses.");
    advise('rm:w15-54', "Keep the potion. Give Nepheli the Stormhawk King after speaking to Gideon about her despair. Delay the Fingerslayer Blade handoff until you own the Dung Eater Puppet and Magic Scorpion Charm.");
    transfer('rm:w15-59','rm:w23-45',1223);
    revise('rm:w15-59',"Nepheli Loux Puppet","Give Seluvis’s Potion to Nepheli instead of the Stormhawk King. This ends her quest. After handing Ranni the Fingerslayer Blade, descend the cliffs to Pidia and loot the puppet.");
    step('rm:w15-68').text.splice(0,3,"Give Nepheli the Stormhawk King. Keep Seluvis’s Potion for the Dung Eater.");
    const puppet = step('rm:w15-79').text.splice(0,5).slice(1);
    move('rm:w15-72','rm:w23-40');
    move('rm:w15-63','rm:w15-72');
    move('rm:w15-64','rm:w15-63');
    for (const id of ['rm:w15-72','rm:w15-63','rm:w15-64']) step(id).region = "Seluvis · Leyndell detour";
    revise('rm:w15-72',"Free the Dung Eater","Before entering Altus, buy Boiled Prawn from Boggart if available. If he is already at the moat, finish his dialogue before the invasion.",
      "With two Great Runes and Roundtable access, defeat the Draconic Tree Sentinel. From East Capital Rampart, take the lift down, enter the building and climb the ladder and stairs for a Seedbed Curse.",
      "Show it to the red phantom at Roundtable Hold for the Sewer-Gaol Key. Descend the well below Avenue Balcony. From Underground Roadside, turn left out of the room, drop through the grate and pass the rats and flowers. Climb the ladder and unlock his cell. Tell him to leave.");
    revise('rm:w15-63',"Administer Seluvis’s Potion","Read his message at Roundtable Hold. Defeat him at the outer moat north of Leyndell for the Sword of Milos, then speak to his phantom again. Return to his chair in the sewer cell and give the potion instead of Seedbed Curses.",
      "Wait for his dialogue to finish. Kill him before reloading to collect the Omen Set. The Fell Curse ending is reserved for Journey 2.");
    revise('rm:w15-64',"Dung Eater Puppet",...puppet,"Spend five Starlight Shards on the Dung Eater Puppet. Rest and return if needed. Do not give Ranni the blade yet.");
    step('rm:w23-45').text.splice(1,1);
    step('rm:w23-45').title = "Carian Inverted Statue & Seluvis’s gear";
    for (const id of ['rm:split:2218','rm:extra:2232']) {
      move(id,id==='rm:split:2218'?'rm:w35-133':'rm:split:2218');
      step(id).region = "Stormveil revisited";
      step(id).text = ["After Morgott, finish Kenneth’s Fort Haight dialogue and rest at Godrick the Grafted. Check the throne room for Kenneth, Nepheli and Gostoc."];
    }
    transfer('rm:w45-63','rm:w45-58',36,1629);
    step('rm:w45-58').text.push(...step('rm:w45-63').text.splice(0,4));
    step('rm:w45-63').text.unshift("Free the Dung Eater, defeat his moat invasion and speak to him again at Roundtable Hold. Keep him alive this time.");
    step('rm:w45-65').text.shift();
    step('rm:w32-79').text.splice(step('rm:w32-79').text.indexOf("Challenge Sellen:"));
    step('rm:w32-79').text.push("Use the gold sign. Collect the crown after Sellen transforms. The red sign trades her rewards for a non-unique smithing stone.");
    step('rm:w32-82').text.shift();
    move('rm:w45-42','rm:w45-44');
    advise('rm:w45-44',"Choose gold for the Rotten Winged Sword Insignia. Reload, exhaust Millicent’s dialogue without landing on her, then reload for the Unalloyed Gold Needle.");
    step('rm:w45-42').text.unshift("After retrieving the needle, return to Gowry’s Shack. If Gowry is still mourning, kill him for the drops.");
    revise('rm:w49-46',"Warrior Jar Shard","Kill Alexander in Limgrave only after securing Shard of Alexander and completing Jar-Bairn’s quest in Journey 1.");
    step('rm:w48-13').text = [...step('rm:w48-13').text.slice(0,8).filter(p=>!p.startsWith('D:')), "Without restoring saves, each journey grants one ending. Three ending achievements take three journeys. Decline the next journey prompt.", ...step('rm:w48-13').text.slice(10,14)];
    step('rm:w48-13').title = "Choose an ending";
    advise('rm:w48-13',"Meeting the Three Fingers locks out every other ending unless Miquella’s Needle is used in Dragonlord Placidusax’s arena. So take your ending first (for Age of the Stars: Ranni’s blue sign instead of Marika). The charred door and Hyetta’s Frenzied Flame Seal below come after it, before you start the next journey.");
    revise('rm:w49-6',"Final sweep & Patches","Finish Patches’ encounters and gestures before killing him at Murkwater Cave for his leather armor. Check the open list and the NG+ checklist in Collection.",
      "Spend remembrances and use all seven mausoleums and three DLC coffins. Prioritize three-choice bosses like the final DLC boss. Track remaining rewards before starting Journey 2 at Roundtable Hold.",
      "Keep this save in the app. Continue to the alternate rewards without resetting your collection.");
    advise('rm:d8-1',"Before approaching Shadow Keep or crossing east of Bonny Village, obtain Thiollier’s Concoction and Forager Brood Cookbook [7]. Finish the cross conversations before the charm breaks.");
    step('rm:d11-6').text.unshift(...step('rm:d10-68').text.slice(0,3),"After the charm breaks, finish Moore’s cookbooks and choose ‘Put it behind you’ so his gear drops in Enir-Ilim.",...step('rm:d10-68').text.slice(-4));
    revise('rm:d10-68',"Moore’s equipment","Loot Moore’s shield, armor and bell bearing after the group battle.");
    move('rm:d10-68','rm:d20-46');
    move('rm:extra:4583','rm:d10-68');
    move('rm:extra:4465','rm:d20-54');
    move('rm:extra:3715','rm:d12-71');
    for (const id of ['rm:d10-68','rm:extra:4583','rm:extra:4465']) step(id).region="Enir-Ilim";
    step('rm:extra:3715').region="Shadow Keep";
    advise('rm:d12-32',"Take the gold sign for Swift Slash before entering Messmer’s chamber. Save both red signs for Journey 2.");
    step('rm:d12-40').text.shift();
    advise('rm:d13-56',"Summon Hornsent inside the arena. Exhaust his dialogue after the fight so he invades on the stairs before Romina.");
    move('rm:d12-35','rm:d19-64');
    step('rm:d12-35').region="Ancient Ruins of Rauh";
    revise('rm:d12-35',"Hornsent’s invasion","Defeat Hornsent on the stairs to the Church of the Bud for Falx and his set. If he did not help against Messmer, check the group fight at Enir-Ilim instead.");
    advise('rm:d19-65',"Before burning the sealing tree, finish the Storehouse letters, give Ansbach the scroll and tell Thiollier St. Trina’s words.");
    step('rm:d13-9').text.pop();
    advise('rm:d13-9',"Use Grace for the spirit ash. Keep Occultation for the second journey.");
    advise('rm:d14-27',"Use Grace, then combine with Anna before NG+. For separate copies of both ashes plus the sword, plan a third cycle.");
    transfer('rm:d18-17','rm:d18-21',5015,5016);
    const peak = step('rm:d18-17');
    peak.text = peak.text.slice(0,-5);
    peak.title="Rock Heart & Jagged Peak Summit";
    advise('rm:d18-17',"Leave the priestess awake this journey. Summon Igon inside Bayle’s arena.");
    // Separate the post-Bayle return trip from the summit approach.
    const altar = {...peak,id:'altar:bayle',title:'Priestess Heart & Flowerstone Gavel',m:step('rm:d18-21').m.splice(1),n:peak.n, text:["Return to the Grand Altar after Bayle. Collect both rewards where the priestess stood. Choose Bayle’s Flame Lightning this journey and Bayle’s Tyranny next."]};
    delete altar.advice;
    peak.n=[];
    steps.splice(steps.indexOf(step('rm:d18-23'))+1,0,altar);
    revise('rm:d12-36',"Lacerating Crossed-Tree","Before Messmer, suggest Hornsent to Leda at Highroad Cross. Use the red sign by the Shadow Keep boats to help Leda kill Hornsent. Return to her for the talisman, reload and discuss Ansbach.");
    revise('rm:d12-95',"Ansbach’s Longbow","Finish Freyja’s letter first. Use the red sign in Ansbach’s Storehouse room to help Leda kill him for the longbow and armor.");
    move('rm:d12-98','rm:d20-61');
    step('rm:d12-98').region="Enir-Ilim";
    revise('rm:d12-98',"Ansbach’s Set","Collect the set from Ansbach’s body after the final battle.");
    revise('rm:d12-100',"Retaliatory Crossed-Tree","Return to Leda at Highroad Cross after defeating Ansbach for the second talisman.");
    revise('rm:d14-31',"Sword of Night","Complete Ymir’s quest again. Give Jolán the Iris of Occultation for the sword.");
    advise('rm:d18-21',"Get Black Syrup from Moore before the charm breaks. Give it to Thiollier and say you are weary of life. Use the concoction before killing Bayle. Trade the heart for the other spell.");
    const second = ['rm:w49-46','rm:w15-59','rm:w45-41','rm:w45-63','rm:d12-36','rm:d12-95','rm:d12-100','rm:d13-11','rm:d14-31','rm:d18-21','rm:d18-22'];
    const florissax=step(second.at(-2));
    step('rm:d18-26').n.push(...florissax.n);
    florissax.n=[];
    for (const id of second) {
      move(id,steps.at(-1).id);
      step(id).journey=2;
      step(id).region=step(id).game==='dlc'?'Journey 2 · Shadow rewards':'Journey 2 · Base rewards';
    }
    advise('rm:w49-46',"Alternate rewards only. Replay the required areas, check Collection → New Game Plus for outstanding exchanges, and defeat Starscourge Radahn and Mohg again for DLC access.");
    // Disambiguate identical map labels using the walkthrough’s named locations.
    const anchor = (s,i) => {
      const [layer,x,y]=MK.list[i];
      Object.assign(s,{map:MK.maps[layer],x,y});
    };
    function relocate(i, target) {
      for (const s of steps) for (const key of ['m','n']) s[key]=s[key].filter(j=>j!==i);
      step(target).m.push(i);
    }
    relocate(4796,'rm:d1-14');
    relocate(4250,'rm:d8-38');
    relocate(4732,'rm:split:4250');
    relocate(4309,'rm:d10-10');
    relocate(4388,'rm:d1-87');
    for (const [id,i] of [['rm:d1-14',4796],['rm:split:4250',4732],['rm:d1-87',4388],['rm:d18-17',4971]]) {
      anchor(step(id),i);
      step(id).card=i;
    }
    revise('rm:d1-14',"Scorched Ruins · Scadutree Fragment",...step('rm:d1-14').text.slice(0,2));
    step('rm:d1-22').text.pop();
    revise('rm:split:4250',"Three-Path Cross","Read the cross by Hornsent and Freyja. Collect the nearby fragment at the grace.");
    step('rm:d1-87').text=step('rm:d1-87').text.slice(0,2);
    move('rm:d1-60','rm:d5-18');
    step('rm:d1-60').region="Cerulean Coast";
    step('rm:d1-60').text.shift();
    relocate(3654,'rm:d13-55');
    relocate(3688,'rm:d13-50');
    relocate(3684,'rm:d13-50');
    anchor(step('rm:d13-50'),3688);
    step('rm:d13-50').card=3688;
    step('rm:d13-50').text.pop();
    // Keep the arrival grace separate from the stele.
    const entry=step('rm:d1-4');
    const grace={...entry,id:'arrival:shadow',title:'Enter the Realm of Shadow',m:[4914],n:[],card:4914,text:entry.text.splice(0,3)};
    anchor(grace,4914);
    entry.m=[4860];
    delete entry.advice;
    steps.splice(steps.indexOf(entry),0,grace);
    // These sheet-only rewards inherited the position of the preceding action.
    // Use a known landmark at the actual hand-in, keeping save keys independent.
    for (const [id,item,landmark] of [
      ['rm:w49-46',5637,2373], ['rm:w45-42',5634,2506],
      ['rm:w45-63',5775,1007], ['rm:w15-64',5744,1314],
      ['rm:d12-36',5633,4262], ['rm:d12-100',5632,4262],
      ['rm:d12-98',5893,4413]
    ]) {
      const a=MK.list[item];
      a.splice(0,3,...MK.list[landmark].slice(0,3));
      anchor(step(id),item);
      a[5]=step(id).text.at(-1);
    }
    // Alternate choices must not postpone ordinary pickups or farming.
    for(const id of second) {
      const s=step(id);
      for (const key of ['n','sell','farm']) {
        if (!s[key]?.length) continue;
        const next=steps.filter(t=>!t.journey && t.map===s.map && !t.id.startsWith('rm:extra:'));
        for(const i of s[key]){
          const [,x,y]=MK.list[i];
          const dist=t=>Math.hypot(x-t.x,y-t.y);
          const dest=next.reduce((a,b)=>dist(a)<dist(b)?a:b);
          (dest[key]??=[]).push(i);
        }
        s[key]=[];
      }
    }
    // The source matcher reversed pairs of identically named enemies.
    // (The two Tibia Mariners of Summonwater and Wyndham Ruins were such a pair; data/sheet-picks.json now ties each to its line.)
    for(const [first,last,cutA,cutB] of [
      ['rm:w11-4','rm:w38-62',1,5]
    ]) {
      const a=step(first), b=step(last);
      const introA=a.text.slice(0,cutA), introB=b.text.slice(0,cutB);
      a.text=[...introB,...a.text.slice(cutA)];
      b.text=[...introA,...b.text.slice(cutB)];
      [a.region,b.region]=[b.region,a.region];
      const x=steps.indexOf(a), y=steps.indexOf(b);
      [steps[x],steps[y]]=[b,a];
    }
    const prawn=step('rm:w10-23'), moat=step('rm:extra:1895');
    prawn.m=[1890,1895]; prawn.card=1895; anchor(prawn,1895);
    prawn.text[2]="Buy Boiled Prawn to move Boggart to Leyndell’s outer moat.";
    moat.m=[802]; moat.card=802; anchor(moat,802);
    moat.text=["Speak to Boggart before triggering the Dung Eater invasion. Buy Boiled Crab here."];
    move(moat.id,'rm:w15-72');
    moat.region=step('rm:w15-72').region;
    function follow(id,after) {
      move(id,after);
      step(id).region=step(after).region;
    }
    step('rm:extra:2110').text.unshift(step('rm:w3-13').text.shift());
    follow('rm:w3-13','rm:extra:2118');
    step('rm:w10-30').text.push(step('rm:w10-31').text.shift());
    follow('rm:w10-31','rm:w43-31');
    follow('rm:split:4380','rm:d10-10');
    const tunnel=step('rm:w15-37'), gaol=step('rm:extra:1230');
    gaol.m.push(...tunnel.m.splice(0,4));
    gaol.text=tunnel.text.splice(0,9);
    follow(tunnel.id,'rm:w34-21');
    // A vendor inventory is not a group of overworld pickups. These entries
    // shared placeholder coordinates, including the entire remembrance shop.
    const hold = MK.hold=[];
    for (const s of steps) if (s.sell) {
      s.sell=s.sell.filter(i=>{
        if (!/Roundtable Hold/i.test(MK.list[i][5]) && i!==5745) return true;
        hold.push(i);
        return false;
      });
    }
    MK.list[5745][5]="Obtained with Sword Lance. Remove the Ash of War at a grace or with Hewg.";
    step('rm:d6-6').sell=step('rm:d6-6').sell.filter(i=>i!==5739 && i!==5740);
    altar.m.push(5740);
    step('rm:d18-21').m.push(5739);
    step('rm:d18-21').text.push("At the altar exchange the second Heart of Bayle for Bayle’s Tyranny.");
    // Separate the gaol, moat and Roundtable interactions from the later sewer sweep.
    const key=step('rm:w33-109');
    key.title="Volcano Manor · Somber Smithing Stone [7]";
    key.text.pop(); key.m=[623]; key.card=623;
    hold.push(5776);
    const depth=step('rm:w36-85');
    depth.title="Frenzied Flame Proscription";
    depth.text=depth.text.slice(0,14);
    depth.m=[953,3616,3194];
    anchor(depth,953); depth.card=953; depth.miss=null;
    step('rm:w36-30').text.shift();
    const grave=step('rm:w34-65');
    grave.title="Auriza Hero’s Grave · Golden Epitaph";
    grave.m=grave.m.filter(i=>i!==821);
    grave.text=grave.text.slice(3,7);
    const invasion=step('rm:w36-86');
    follow(invasion.id,moat.id);
    Object.assign(invasion,{title:"Outer moat · Dung Eater’s invasion",m:[821,836,1886,1898,5750],card:821,
      text:["Read the message at Roundtable Hold. At the moat, ask Boggart about the Dung Eater, reload and exhaust his dialogue for the Seedbed Curse, Iron Ball and Blackguard’s Iron Mask.",
        "Defeat the invading Dung Eater for Sword of Milos. Remove Braggart’s Roar from Iron Ball at a grace. Return to the phantom at Roundtable Hold before visiting his cell."]});
    anchor(invasion,821);
    for(const i of [1886,1898,5750]) MK.list[i].splice(0,3,...MK.list[802].slice(0,3));
    step('rm:w15-63').text[0]="Return to the Dung Eater tied to the chair in the sewer cell. Choose Seluvis’s Potion instead of giving him Seedbed Curses.";
    // Two map records describe the same unique sword. The invasion is the planned source.
    MK.alias={994:836,
      // One item, two map records. Each row: the saved item page (app/data/cards.json "where") gives one source, or says the two exclude each other.
      2342:3146, // Twinned Set: "Earliest location: Limgrave East upon killing D, Hunter of the Dead" / "Obtained at end of D, Hunter of the Dead's questline": the route keeps D alive
      3643:3210, // Ash of War: Golden Land: one place on its page ("Can be found in Deeproot Depths, from the Great Waterfall Crest site of grace"); 3643 is the same spot drawn on the Ashen Capital map
      3642:3208, // Staff of the Avatar: one place on its page (the Erdtree Avatar of Deeproot Depths); 3642 is the same spot drawn on the Ashen Capital map
      3632:1254, // Ritual Shield Talisman: one place on its page (in front of the Colosseum door); 3632 is the same corpse on the Ashen Capital map
      3614:1268, // Crucible Scale Talisman: one place on its page (Leyndell Catacombs); 3614 is the same altar on the Ashen Capital map
      5641:2323, // Gold Scarab / Golden Scarab: the sheet's own line "You'll need to kill the duo boss in Abandoned Cave in Caelid to obtain it" is the drop of marker 2323 ("Dropped by Cleanrot Knight (Sickle) & Cleanrot Knight (Spear) boss found in Abandoned Cave")
      3953:4278  // Message from Leda: "Left near the any of Miquella's Crosses, after defeating Messmer the Impaler": one message, read at whichever cross
    };
    { const gone=new Set(Object.keys(MK.alias).map(Number)); for (const s of steps) for (const k of ['m','n']) s[k]=s[k].filter(i=>!gone.has(i)); }
    step('rm:w49-6').text[1]="Open the Roundtable checklist below. Spend your remembrances before starting Journey 2. Check the ten duplications and remaining exchanges.";
    // Map sightings are references. A route visit needs an authored action or inventory.
    const visits = new Set([1895,2232,3715,4465]);
    const references=[];
    advise('rm:d12-71',"Speak with Ansbach on the first floor and Freyja on the seventh. Report her question before handing over the scroll, then reload for her letter.");
    advise('rm:d18-26',"Return to Igon’s last location for his equipment. If you missed the summon, still check for his body.");
    for (let k=steps.length-1;k>=0;k--) {
      const s=steps[k];
      if (!s.id.startsWith('rm:extra:') || s.m.length!==1 || s.sell?.length || s.farm?.length) continue;
      const i=s.m[0], a=MK.list[i];
      if (a[3]!=='NPCs' || visits.has(i) || /merchant/i.test(a[4]) || s.advice) continue;
      references.push(i);
      steps.splice(k,1);
    }
    MK.cats.NPCs.kind='p';
    localize(steps,MK,references);
    return references;

  }

// Distances are in native map pixels at zoom 5. Never compare different floors/maps.
const radius = 112;
function localize(steps, MK, references) {
  const rows = MK.list;
  const distance = (s,i) => MK.maps[rows[i][0]] === s.map
    ? 8192 * Math.hypot(s.x-rows[i][1],s.y-rows[i][2]) : Infinity;
  const graces = rows.flatMap((a,i)=>a[3]==='Sites of Grace'?[i]:[]);
  const nearestGrace = s => graces.reduce((best,i)=>distance(s,i)<distance(s,best)?i:best);
  const remote = [];
  const keep = new Set();
  for (const s of steps) {
    delete s.travel;
    for (const key of ['m','n','farm','sell']) {
      if (!s[key]) continue;
      s[key] = s[key].filter(i=>{
        if (distance(s,i)>radius) {
          remote.push({i,s,key});
          return false;
        }
        keep.add(i);
        return true;
      });
    }
    if (!s.m.includes(s.card)) delete s.card;
  }
  // Preserve authored travel prose separately from the actual local checklist.
  // Prefer the same chapter. Create an explicit stop if no local match exists.
  const insertions = new Map();
  const stops = [...steps];
  // Reachability: the sheet's own order is the only evidence that a thing can be reached at a point of the route.
  // A thing may move to another stop of its own chapter, or to a later stop, never to an earlier chapter that
  // merely lies close on the map (Moonlight Altar is not reachable from South Liurnia).
  const order = new Map(steps.map((x,k)=>[x,k])), hostOf = new Map();
  const rank = t => order.get(hostOf.get(t) || t);
  const allowed = (t,s) => t.region===s.region || rank(t)>=rank(s);
  for (const {i,s,key} of remote) {
    const a = rows[i];
    if (key==='m') {
      const name = a[4].split(/ - | \(/)[0];
      const notes = s.text.filter(p=>p.startsWith(name+':'));
      if (notes.length) s.text=s.text.filter(p=>!notes.includes(p));
    }
    if (keep.has(i)) continue;
    keep.add(i);
    let best=Infinity, nearby=Infinity;
    let closest, local;
    for (const t of stops) {
      if ((t.journey||1)!==(s.journey||1) || !allowed(t,s)) continue;
      const d=distance(t,i), score=d+(t.region===s.region?0:32);
      if (!t.local && score<best) { closest=t; best=score; }
      if (d<=radius && score<nearby) { local=t; nearby=score; }
    }
    if (local) {
      (local[['sell','farm'].includes(key)?key:'n'] ??= []).push(i);
      continue;
    }
    const parent=closest || s;
    const t={id:'local:'+a.slice(0,5).join('|'),game:parent.game,region:parent.region,
      journey:parent.journey,map:MK.maps[a[0]],x:a[1],y:a[2],title:a[4],card:i,
      boss:a[3]==='Bosses',m:[i],n:[],imgs:[],miss:"",text:[a[5] || 'Check the marked location before continuing.'],local:true};
    if (key==='sell' || key==='farm') {
      t[key]=[i];
      t.m=[];
      t.title=(key==='sell'?'Shop':'Farm')+' · '+rows[nearestGrace(t)][4];
    }
    if (!insertions.has(parent)) insertions.set(parent,[]);
    insertions.get(parent).push(t);
    hostOf.set(t, hostOf.get(parent) || parent);
    stops.push(t);
  }
  for (const [parent,children] of [...insertions].reverse()) {
    const required=[];
    for (const t of children) {
      const ids=[...t.m,...t.n];
      const goal=ids.find(i=>MK.cats[rows[i][3]].kind==='g');
      if (goal==null && !t.sell && !t.farm) {
        references.push(...ids);
        continue;
      }
      if (goal!=null && goal!==t.card) {
        t.title=rows[goal][4]; t.card=goal;
        t.text=[rows[goal][5] || 'Check the marked location before continuing.'];
        t.n=ids.filter(i=>i!==goal); t.m=[goal];
      }
      required.push(t);
    }
    steps.splice(steps.indexOf(parent)+1,0,...required);
  }
  for (const [k,s] of steps.entries()) {
    const prev=steps[k-1];
    if (prev && (s.map!==prev.map || Math.hypot(s.x-prev.x,s.y-prev.y)*8192>320)) {
      const i=nearestGrace(s);
      if (distance(s,i)<410) s.travel=rows[i][4];
    }
  }
}
if (typeof module !== 'undefined') module.exports = {planJourney,radius};

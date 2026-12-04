// Only the observation is a local case fact. The campaign records the confirmed token.
const nodes = {
  expedition:{
    id:'twin-spool', label:'并槽木线轴', prerequisite:'sealed-order', lane:'terms',
    observation:{label:'抽屉里的两道压痕', sourceLabel:'军需档房 · 军需官的失物抽屉',
      text:'抽屉软布上留着两槽的压痕，恰好合住柜面那只木线轴。两根余线颜色不同，线头却都从左边压过右边。'},
    inspect:{at:'Z06', target:'quartermaster', label:'问军需官柜上的线轴是从哪儿来的',
      beats:[['quartermaster','昨晚我亲手把它收进抽屉了。今早它又搁在柜上，你瞧，布上的印子还在。'],
        ['investigator','把线轴平放下去，两条槽正好贴住压痕。槽里一深一浅两根线，结都朝着同一边。']]},
    collect:{at:'Z06', target:'quartermaster', label:'对照两股余线，记下旧结法',
      detail:'请军需官托住线轴，把两道槽里线头的压向分别画下来。',
      beats:[['investigator','先画深线，再画浅线。两个结都是左线压右线。画好了，线轴放回军需官手里。']]},
  },
  desire:{
    id:'crescent-comb', label:'缺月铜梳', prerequisite:'ledger-read', lane:'account',
    observation:{label:'两张寄存描样的齿缺', sourceLabel:'中介所 · 柜员的寄存描样',
      text:'柜员另存的两张描样落款日期不同。把铜梳轮流压上去，缺齿都嵌入同一个月牙形的空隙。'},
    inspect:{at:'broker', target:'clerk', label:'请柜员展开两张寄存描样',
      beats:[['clerk','这把梳子前后寄存过两回。你把缺的那齿贴上纸边，比一比。'],
        ['investigator','落款差了几天，两个缺口却严丝合缝。翻过来，梳背裂口边还有两道修痕。']]},
    collect:{at:'broker', target:'clerk', label:'翻看梳背，记下两道修痕',
      detail:'请柜员翻过铜梳，沿梳背描出裂缝两侧的修痕。',
      beats:[['investigator','深的一道收住裂缝上端，浅的一道沿着下端合拢。我把两笔都画下，铜梳还给柜员。']]},
  },
  reform:{
    id:'hinged-case', label:'合页小照匣', prerequisite:'condition', lane:'terms',
    observation:{label:'检修台上的匣角印痕', sourceLabel:'调压机房 · 检修台垫布',
      text:'翻起检修台垫布，下面压着两个方角，其中一角带半圈合页的印痕。埃达在布角写着“前庭代收”。'},
    inspect:{at:'control', target:'reform-condition', label:'翻起台布，察看匣角的印痕',
      beats:[['investigator','垫布下面压着一对方角，一角还有半圈合页印。我照着描下来。布边是埃达的字，说东西收在前庭。']]},
    collect:{at:'works', target:'eda', label:'请埃达打开照匣，核对匣角并记录',
      detail:'把检修台的印痕与埃达手里的照匣当面比对，看清匣内留下的刻线。',
      beats:[['investigator','匣角落在描样上，合页也合上了。埃达打开盖子，两张旧像原先并排嵌在这里。'],
        ['investigator','边框已经磨圆了，旁边却多了一道后来补刻的短线。我把短线的位置也画下来。']]},
  },
  lost:{
    id:'route-ribbon', label:'回程路绣带', prerequisite:'guide-sheltered', lane:'handoff',
    observation:{label:'回程图上的折返针孔', sourceLabel:'集散点 · 迷路告示旁的回程图',
      text:'回程图的折角留着两排细针孔。图旁的小字说，照这条路绣的带子由向导收着，他已经到了接应站。'},
    inspect:{at:'lost-square', target:'lost-notice', label:'辨认告示旁的回程图',
      beats:[['investigator','折角的两排针孔一路通到接应站。图旁写着“照样绣路，原带在向导处”。我抄下这段折返。']]},
    collect:{at:'lost-station', target:'lost-guide', label:'与向导核对绣带，记下背面的补线',
      detail:'请向导把绣带铺在回程图描样旁，核对路的折角和背面收针的地方。',
      beats:[['investigator','向导铺开绣带，正面绣路的折角与描样合上了。翻过来，两色线在背面打结，仍是左压右。'],
        ['investigator','结旁另有一小截线，后来才补上去。我把它添在描样边上，将绣带叠好交回向导。']]},
  },
};

export const tokenDefinitions = Object.fromEntries(Object.values(nodes).map(({id,label}) => [id,{label}]));

export function tokenActionMap(stageKey) {
  const {id:tokenId} = nodes[stageKey];
  return {
    ['inspect-'+tokenId]:{tokenId,kind:'inspect'},
    ['collect-'+tokenId]:{tokenId,kind:'collect'},
  };
}

export function withTokenNodes(pack,stageKey) {
  const node = nodes[stageKey];
  const observed = 'observed-'+node.id;
  const inspectId = 'inspect-'+node.id;
  const collectId = 'collect-'+node.id;
  const bindsByTarget = Array.isArray(pack.interactions);
  const presentation = bindsByTarget ? pack : pack.investigation;
  const fact = {id:observed,kind:'fact',source:observed,...node.observation,capabilities:[]};
  const card = {title:fact.label,summary:fact.text,keywords:[fact.label],lane:node.lane};
  const actions = [];
  const hotspots = {...pack.hotspots};
  const beats = {...presentation.investigationBeats};
  const backdrops = {...presentation.investigationBackdrops};

  for (const [step,id,required] of [[node.inspect,inspectId,node.prerequisite],[node.collect,collectId,observed]]) {
    const {at,target,label,detail} = step;
    const point = hotspots[at].find(p => p.id === target);
    if (!point) throw new TypeError('Missing token hotspot: '+at+'/'+target);
    const action = {id,at,target,label,type:'interact',entry:'hotspot',cost:1,
      requires:[required],visibleIf:bindsByTarget ? required : [required],
      ...(id === inspectId ? {grant:observed} : {detail,requiresConfirmation:true})};
    actions.push(action);
    // Interaction packs bind by target. Action packs list IDs on each placed hotspot.
    if (!bindsByTarget) {
      hotspots[at] = hotspots[at].map(p => p.id === target ? {...p,actions:[...p.actions,id]} : p);
    }
    beats[id] = step.beats;
    const {actions:_actions,...anchor} = point;
    const {image,description} = pack.nodes.find(place => place.id === at);
    backdrops[id] = {description,hotspots:[anchor],...(image ? {image} : {})};
  }

  const investigation = {...presentation,investigationBeats:beats,investigationBackdrops:backdrops,
    investigationCards:{...presentation.investigationCards,[observed]:card}};
  if (bindsByTarget) return {...investigation,interactions:[...pack.interactions,...actions],
    evidence:{...pack.evidence,[observed]:fact}};
  return {...pack,actions:[...pack.actions,...actions],evidence:[...pack.evidence,fact],hotspots,investigation};
}

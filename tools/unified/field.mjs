import {fieldOptions,needsFieldConfirmation} from '../../dist/field-actions.mjs';
import {SAFE_SCENE,SCENE} from '../../dist/hud-gl.mjs';
import {drawScene,pointInHotspot} from '../../dist/scene-gl.mjs';
import {buildV03Command,reasonText,resolveActionConfirmText} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {createRenderer} from '../../dist/webgl.mjs';
import {drawV04SettlementModal} from '../../dist/v04-ui.mjs';

export function button(label,run) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.addEventListener('click',run);
  return node;
}
function paragraph(text) {
  const node = document.createElement('p');
  node.textContent = text;
  return node;
}
const option = (id,label) => new Option(label,id);
const beats = scene => scene?.beats.map(beat => paragraph(`${beat.speakerLabel} · ${beat.text}`)) ?? [];

export function fieldView({confirm,execute}) {
  const field = document.getElementById('field'), canvas = document.getElementById('game');
  const progress = document.getElementById('progress'), actions = document.getElementById('target-actions');
  const items = document.getElementById('items'), target = document.getElementById('target');
  const journal = document.getElementById('journal'), response = document.getElementById('response');
  const review = document.getElementById('review'), reviewContent = document.getElementById('review-content');
  const status = document.getElementById('case-status'), caseActions = document.getElementById('case-actions');
  let session, raw, model, history, renderer, objects = [], selectedItem = '', selectedTarget = '';

  function paint() {
    if (!model || !renderer?.begin()) return;
    objects = drawScene(renderer,SCENE,model,selectedItem,0,selectedTarget,SAFE_SCENE,{reducedMotion:true});
    if (model.settlement && raw.phase === 'complete') {
      drawV04SettlementModal(renderer,model,SCENE,{},()=>{});
    }
    renderer.end();
  }
  new ResizeObserver(paint).observe(canvas);

  function renderActions() {
    caseActions.replaceChildren();
    for (const action of raw.actions) {
      const discard = action.entry === 'box' && action.type === 'discard' && action.args.instanceId === selectedItem;
      if (!discard && action.entry !== 'case') continue;
      const node = button(action.label,async () => {
        const command = buildV03Command(raw,action);
        const text = discard ? '确认舍弃选中的原件？' : '确认结束调查？本案将以未送还结束。';
        if (await confirm(action.label,text)) await execute(command);
      });
      node.disabled = !action.enabled;
      node.dataset.action = action.id;
      caseActions.append(node);
    }
    actions.replaceChildren();
    const point = objects.find(point => point.id === selectedTarget);
    if (!point) return;
    const at = history.records.filter(record => record.position === raw.position);
    for (const choice of fieldOptions(point,point.actions,at,selectedItem)) {
      const cost = choice.cost > 0 ? ` · ${choice.cost} 时` : '';
      const node = button(choice.label+cost,async () => {
        if (choice.status === 'review') {
          const record = choice.record;
          showReview(beats(session.review(record.revision)).concat(record.feedback.map(paragraph)));
          return;
        }
        const command = buildV03Command(raw,choice);
        const live = raw.actions.find(action => action.id === choice.id);
        if (needsFieldConfirmation(live) &&
            !await confirm(choice.label,resolveActionConfirmText(choice,{target:point,evidence:model.evidence}))) return;
        await execute(command);
      });
      if (choice.id) node.dataset.action = choice.id;
      node.disabled = !['execute','review'].includes(choice.status);
      node.title = reasonText(choice.disabledReason) ?? '';
      actions.append(node);
    }
  }

  function selectTarget(id) {
    selectedTarget = id;
    target.value = id;
    paint();
    renderActions();
  }

  function renderTargets() {
    target.replaceChildren(option('','选择目标'),
      ...objects.filter(point => point.mode !== 'hidden' || point.id === selectedTarget)
        .map(point => option(point.id,point.label)));
    if (!objects.some(point => point.id === selectedTarget)) selectedTarget = '';
    target.value = selectedTarget;
    renderActions();
  }

  canvas.addEventListener('click',event => {
    if (!renderer || !session) return;
    const point = renderer.toLogical(event);
    const hit = objects.find(object => pointInHotspot(object,point));
    selectTarget(hit?.id ?? '');
  });
  target.addEventListener('change',() => selectTarget(target.value));
  items.addEventListener('change',() => {
    selectedItem = items.value;
    paint();
    renderTargets();
  });

  function showReview(nodes) {
    if (!nodes.length) return;
    reviewContent.replaceChildren(...nodes);
    if (!review.open) review.showModal();
  }
  journal.addEventListener('click',() => {
    const nodes = raw.evidence.map(fact => {
      const entry = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = fact.label ?? fact.id;
      entry.append(title,paragraph(fact.text ?? ''));
      const recalled = history.evidence.get(fact.id);
      if (recalled?.scene) entry.append(button('回顾对白',() => showReview(beats(recalled.scene))));
      return entry;
    });
    for (const record of history.records.filter(record => !record.acquired.length && (record.scene || record.feedback.length))) {
      nodes.push(button('回顾 · '+record.action.label,() =>
        showReview(beats(session.review(record.revision)).concat(record.feedback.map(paragraph)))));
    }
    showReview(nodes.length ? nodes : [paragraph('暂无已取得的材料。')]);
  });

  return {
    clear() {
      session = null; model = null; raw = null;
      objects = []; selectedTarget = ''; selectedItem = '';
      field.hidden = true;
      status.replaceChildren();
      caseActions.replaceChildren();
      progress.replaceChildren();
      for (const key of Object.keys(progress.dataset)) delete progress.dataset[key];
      response.replaceChildren();
    },
    set(next,scene,message) {
      session = next;
      raw = session.view();
      model = adaptRuntimeView(raw,{lowDifficultyHints:false});
      history = session.reviewField();
      selectedTarget = '';
      field.hidden = false;
      renderer ??= createRenderer(canvas,{onInvalidate:paint});
      const {caseId,configId,position,revision,elapsed,phase} = raw;
      const {packVersion} = session.binding;
      Object.assign(progress.dataset,{caseId,configId,position,revision,elapsed,phase,packVersion});
      const outcome = raw.report?.outcome?.result;
      status.textContent = phase === 'explore' ? [
        raw.focused && '调查对象 · '+raw.focused.label, raw.blockedResolution,
      ].filter(Boolean).join('　') : '';
      canvas.setAttribute('aria-label',phase === 'failed' ? raw.notice : raw.report?
        `调查结果。用时 ${elapsed} 时，预算 ${raw.timeLimit} 时。`:
        '调查现场。下方可用键盘选择同一现场目标。');
      progress.textContent = `${model.area.name} · ${elapsed} / ${raw.timeLimit} 时`;
      items.replaceChildren(option('','未选道具'),...raw.box.items.map(item =>
        option(item.instanceId,item.label+(item.usesLeft == null ? '' : ` · 余 ${item.usesLeft}`))));
      if (!raw.box.items.some(item => item.instanceId === selectedItem)) selectedItem = '';
      items.value = selectedItem;
      paint();
      renderTargets();
      response.replaceChildren(...beats(scene));
      if (phase === 'failed') response.append(paragraph(raw.notice));
      else if (message) response.append(paragraph(message));
      if (outcome) response.append(paragraph(outcome));
      const score = raw.report?.score ?? raw.report?.breakdown?.total;
      if (score != null) response.append(paragraph(`${score} 分`));
    },
  };
}

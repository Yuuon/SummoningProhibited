import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE,SCENE} from '../../dist/hud-gl.mjs';
import {drawScene,pointInHotspot} from '../../dist/scene-gl.mjs';
import {buildV03Command,reasonText,resolveActionConfirmText} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {createRenderer} from '../../dist/webgl.mjs';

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
  let session, raw, model, history, renderer, objects = [], selectedItem = '', selectedTarget = '';

  function paint() {
    if (!model || !renderer?.begin()) return;
    objects = drawScene(renderer,SCENE,model,selectedItem,0,selectedTarget,SAFE_SCENE,{reducedMotion:true});
    renderer.end();
  }
  new ResizeObserver(paint).observe(canvas);

  function renderActions() {
    actions.replaceChildren();
    const point = objects.find(point => point.id === selectedTarget);
    if (!point) return;
    const at = history.records.filter(record => record.position === raw.position);
    const choices = model.fieldOptionsByTarget?.get(point.id) ?? fieldOptions(point,point.actions,at,selectedItem);
    for (const choice of choices) {
      const cost = choice.cost > 0 ? ` · ${choice.cost} 时` : '';
      const node = button(choice.label+cost,async () => {
        if (choice.status === 'review') {
          const record = choice.record;
          showReview(beats(session.review(record.revision)).concat(record.feedback.map(paragraph)));
          return;
        }
        const command = buildV03Command(raw,choice);
        if ((choice.requiresConfirmation || raw.actions.find(action => action.id === choice.id)?.requiresConfirmation) &&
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
      if (raw.contractVersion==='source-observation') {
        const source = history.records.find(record=>record.acquired.includes(fact.id));
        if (source) entry.append(paragraph(`${source.positionLabel} · ${source.targetLabel} · 修订 ${source.revision}`));
      }
      const recalled = history.evidence.get(fact.id);
      if (recalled?.scene) entry.append(button('回顾对白',() => showReview(beats(recalled.scene))));
      return entry;
    });
    for (const record of history.records.filter(record => !record.acquired.length && record.scene)) {
      nodes.push(button('回顾 · '+record.action.label,() => showReview(beats(session.review(record.revision)))));
    }
    showReview(nodes.length ? nodes : [paragraph('暂无已取得的材料。')]);
  });

  return {
    clear() {
      session = null; model = null; raw = null;
      objects = []; selectedTarget = ''; selectedItem = '';
      field.hidden = true;
      progress.replaceChildren();
      for (const key of Object.keys(progress.dataset)) delete progress.dataset[key];
      response.replaceChildren();
    },
    set(next,scene,message) {
      session = next;
      raw = session.view();
      model = adaptRuntimeView(raw,{lowDifficultyHints:false});
      history = session.reviewField();
      if (raw.contractVersion==='source-observation') {
        const local = history.records.filter(record=>record.position===raw.position);
        model.fieldOptionsByTarget = new Map(model.authoredHotspots.map(point=>[point.id,
          fieldOptions(point,model.actions.filter(action=>point.actions.includes(action.id)),local,'')]));
      }
      selectedTarget = '';
      field.hidden = false;
      renderer ??= createRenderer(canvas,{onInvalidate:paint});
      const {caseId,configId,position,revision,elapsed,phase} = raw;
      const {packVersion} = session.binding;
      Object.assign(progress.dataset,{caseId,configId,position,revision,phase,packVersion});
      if (elapsed == null) delete progress.dataset.elapsed;
      else progress.dataset.elapsed = elapsed;
      const outcome = raw.report?.outcome?.result;
      progress.textContent = raw.contractVersion==='source-observation'
        ? model.area.name : `${model.area.name} · ${elapsed} / ${raw.timeLimit} 时`;
      items.replaceChildren(option('','未选道具'),...raw.box.items.map(item =>
        option(item.instanceId,item.label+(item.usesLeft == null ? '' : ` · 余 ${item.usesLeft}`))));
      if (!raw.box.items.some(item => item.instanceId === selectedItem)) selectedItem = '';
      items.value = selectedItem;
      paint();
      renderTargets();
      response.replaceChildren(...beats(scene));
      if (message) response.append(paragraph(message));
      if (outcome) response.append(paragraph(outcome));
      const score = raw.report?.score ?? raw.report?.breakdown?.total;
      if (score != null) response.append(paragraph(`${score} 分`));
    },
  };
}

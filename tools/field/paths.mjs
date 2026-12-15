// Replay assertions only. The runtime never imports these choices.
export const early=['move:go-0-2','focus:subject','attempt:subject:pending-subject','move:go-2-0'];
export const paths={
  'royal-mandate.r10':[
    'read:point-site0-2:id-b move:go-0-1 read:point-site1-2:id-a read:point-site1-3:truth move:go-1-2 verify:subject negotiate:subject read:point-site2-3:safe offer:subject:agree return:subject',
    'read:point-site0-2:id-b move:go-0-1 read:point-site1-2:id-a move:go-1-2 verify:subject negotiate:subject ask:subject:fake read:point-site2-3:safe offer:subject:accept return:subject',
  ],
  'royal-mandate.r12':[
    'move:go-0-1 read:point-site1-2:id-a move:go-1-2 use:point-site2-3:stone verify:subject negotiate:subject move:go-2-1 read:point-site1-3:front read:point-site1-4:truth move:go-1-2 ask:subject:fake ask:subject:abandon offer:subject:agree return:subject',
    'move:go-0-1 read:point-site1-3:front read:point-site1-4:truth read:point-site1-2:id-a move:go-1-2 use:point-site2-3:stone verify:subject negotiate:subject ask:subject:fake ask:subject:abandon offer:subject:agree return:subject',
  ],
};

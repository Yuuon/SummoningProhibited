const path=text=>text.split(' ');
const proof='do-id-a go-0-1 do-id-b go-1-2 identify';
const clinicians='do-doctor accept send';
const concerns='do-instructor do-helper do-withdraw';
const privateConsent='do-reason agree send';

export const plans={
  private:{main:path(`${proof} open ${concerns} ${privateConsent}`),result:[12,11,100]},
  doctor:{main:path(`${proof} open ${clinicians}`),result:[9,8,86]},
  refusalDoctor:{main:path(`${proof} open do-refusal0 ${clinicians}`),result:[10,9,84]},
  original:{main:path(`do-id-a pickup-receipt go-0-1 do-id-b go-1-2 identify open do-refusal0 do-receipt ${concerns} ${privateConsent}`),
    result:[15,14,94]},
  relocation:{main:path(`do-id-a go-0-1 do-id-b go-1-0 pickup-receipt go-0-2 identify open do-refusal0 do-receipt ${concerns} go-2-0 go-0-2 ${privateConsent}`),
    result:[18,17,88],coldActions:['pickup-receipt','do-withdraw','go-2-0']},
  remainingEdge:{main:path('go-0-2 go-2-1 go-1-0')},
};

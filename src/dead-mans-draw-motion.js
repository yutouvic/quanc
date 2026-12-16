// 爆牌时最后一张牌直接进入日志，客户端不会收到包含它的出牌区。
export function motionFor(previous, G) {
  if (!previous) return null;
  if (G.log.length === previous.log.length + 1) {
    const entry = G.log.at(-1);
    if (entry.cards?.length === previous.play.length + Number(entry.bust)) return entry;
  }
  if (G.log.length === previous.log.length && G.play.length === previous.play.length + 1) {
    return 'draw';
  }
  return null;
}

function flip(card) {
  const back = document.createElement('i');
  back.className = 'dmd-back';
  card.append(back);
  const animation = card.animate([
    { transform: 'perspective(550px) rotateY(-180deg)' },
    { transform: 'perspective(550px) rotateY(-90deg) scale(1.07)', offset: .5 },
    { transform: 'perspective(550px) rotateY(0deg)' },
  ], { duration: 360, easing: 'ease-in-out' });
  back.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 180, easing: 'steps(1, end)', fill: 'forwards',
  });
  return animation.finished.finally(() => back.remove());
}

export async function animateCards(root, motion) {
  const cards = [...root.querySelectorAll('.dmd-play .dmd-card')];
  if (!cards.length) return;
  if (motion === 'draw' || motion.bust) await flip(cards.at(-1));
  if (motion === 'draw') return;

  const target = root.querySelector('.dmd-collect');
  const to = target.getBoundingClientRect();
  const jobs = [];
  const crossDuration = 480;
  cards.forEach((card, index) => {
    const saved = index < motion.saved.length;
    if (motion.bust) {
      const cross = document.createElement('i');
      cross.className = 'dmd-cross';
      card.append(cross);
      const frames = [
        { opacity: 0, transform: 'scale(1.6) rotate(-12deg)' },
        { opacity: 1, transform: 'scale(.9)', offset: .35 },
        { opacity: 1, transform: 'scale(1)', offset: .65 },
        { opacity: saved ? 0 : 1, transform: 'scale(1)' },
      ];
      jobs.push(cross.animate(frames, { duration: crossDuration, fill: 'both' }).finished);
    }
    if (!saved) {
      jobs.push(card.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }],
        { delay: crossDuration, duration: 200, fill: 'forwards' }).finished);
      return;
    }
    const from = card.getBoundingClientRect();
    const x = to.left + to.width / 2 - from.left - from.width / 2;
    const y = to.top + to.height / 2 - from.top - from.height / 2;
    const delay = (motion.bust ? crossDuration : 0) + index * 115;
    jobs.push(card.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${x * .25}px, -12px) scale(1.04)`, offset: .25 },
      { transform: `translate(${x}px, ${y}px) scale(.12)`, opacity: 0 },
    ], { delay, duration: 390, easing: 'ease-in', fill: 'forwards' }).finished);
    jobs.push(target.animate([{ boxShadow: '0 0 16px #ffe397' }, { boxShadow: '0 0 0 transparent' }],
      { delay: delay + 320, duration: 180 }).finished);
  });
  await Promise.allSettled(jobs);
}

/** The racers you meet in career mode, one for each rank. Beat one to be allowed to challenge the next. */
export interface RivalDef {
  id: string;
  name: string;
  /** Paint colour of their car. */
  color: number;
  /** Cruising speed in metres per second. */
  pace: number;
  /** How much harder they push when you are ahead (share of their pace). */
  push: number;
  intro: string;
  /** What they say when you beat them, and when they beat you. */
  win: string;
  lose: string;
}

export const RIVALS: RivalDef[] = [
  { id: 'dusty', name: 'DUSTY', color: 0xd89030, pace: 33, push: 0.16, intro: 'You call that thing a car, rookie?', win: 'Beginner\'s luck. Had to be.', lose: 'Go back to delivering pizza!' },
  { id: 'vinny', name: 'VINNY VOLT', color: 0xe8e020, pace: 33.5, push: 0.2, intro: 'Nobody out-runs me in these woods.', win: 'You have got some spark, kid.', lose: 'Shocking, isn\'t it?' },
  { id: 'roxy', name: 'ROXY REDLINE', color: 0xe02848, pace: 34, push: 0.24, intro: 'Try to keep me in sight, sweetheart.', win: 'Okay. That was actually fast.', lose: 'Wave goodbye to my tail lights!' },
  { id: 'duke', name: 'THE DUKE', color: 0x3050d8, pace: 34.5, push: 0.28, intro: 'This desert belongs to me.', win: 'The crown of the desert is yours.', lose: 'Bow to the Duke.' },
  { id: 'nova', name: 'NOVA', color: 0xff30b0, pace: 35, push: 0.32, intro: 'Neon City has one queen. Prove me wrong.', win: 'Long live the new king of the road.', lose: 'The city lights shine for me alone.' },
];

export const getRival = (id: string): RivalDef => RIVALS.find((r) => r.id === id) ?? RIVALS[0];

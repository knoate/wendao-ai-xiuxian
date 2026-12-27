// 每关只取一个选项，预演与结算共用。未选择时沿用旧版冲关规则。
export const gates = [
  ['地劫', ['守元','照常冲关'], ['固本','几率 −5%，败留七成修为'], ['燃寿','几率 +10%，败额外折寿五年']],
  ['心劫', ['静心','照常守心'], ['斩念','几率 −6%，成清心魔，败多一重'], ['明心','耗半数灵力，抵消至多两重心魔']],
  ['天劫', ['避雷','照常破境'], ['雷炼体','几率 −10%，成则气血、物攻 +5%'], ['雷铸魂','几率 −10%，成则法力、法攻 +5%']]
];

export function trialPlan(p, choices = []) {
  const [earth,heart,sky] = gates.map((gate,i) => [1,2].includes(choices?.[i]) ? choices[i] : 0);
  const spirit = heart===2 ? Math.ceil(p.spirit/2) : 0;
  const years = earth===2 ? 8 : 3;
  const bonus = (earth===2 ? 10 : earth ? -5 : 0) +
    (heart===2 ? Math.min(2,p.heartDemon || 0)*4 : heart ? -6 : 0) - (sky ? 10 : 0);
  const blocked = earth===2 && p.lifespan-p.age<=years ? '燃寿须余寿超过八年' :
    heart===2 && (!spirit || !p.heartDemon) ? '明心须有心魔和灵力' : '';
  return {bonus,blocked,spirit,years,keep:earth===1 ? 70 : 30,demon:heart===1 ? 2 : 1,
    stats:sky===1 ? ['hp','atk'] : sky===2 ? ['mp','mAtk'] : [],
    title:[earth,heart,sky].map((v,i)=>gates[i][v+1][0]).join(' · ')};
}

import { BatAlgorithm } from "./bat-algorithm.js";
import { defaults } from "./algorithm-config.js";
import { accepted, interpolate, move, nextLoudness, nextPulse, perturbation, velocityComponent } from "./bat-math.js";

export const n = value => String(Number(value.toPrecision(12)));
export const vector = values => "(" + values.map(n).join(", ") + ")";
const input = (label,value,min,max,integer=false) => ({label,value,min,max,integer});

export const calculators = [
  {id:"frequency",title:"Frequency update",formula:"f = fₘᵢₙ + (fₘₐₓ − fₘᵢₙ) × β",
    symbols:"f is the sampled frequency, fₘᵢₙ and fₘₐₓ are its bounds, and β is a uniform draw in [0, 1).",
    why:"Frequency scales the displacement term in the velocity update.",
    inputs:[input("Minimum frequency",0,0),input("Maximum frequency",2,0),input("Sample β",0.5,0,1)],
    compute([lo,hi,b]) {
      if (hi<lo) throw RangeError("Maximum frequency must be at least the minimum.");
      return [[n(lo)+" + ("+n(hi)+" − "+n(lo)+") × "+n(b),"Range "+n(hi-lo)+" · scaled sample "+n((hi-lo)*b)],interpolate(lo,hi,b)];
    }},
  {id:"velocity",title:"Velocity update",formula:"v′ = v + (x − x★) × f",
    symbols:"v and v′ are old and provisional velocity, x is the old position, x★ is the iteration-start best position, and f is the generated frequency. Apply this per axis.",
    why:"Combines velocity history with a frequency-scaled position difference.",
    inputs:[input("Old velocity X",0),input("Old velocity Y",0),input("Old X",2),input("Old Y",0),input("Best X",1),input("Best Y",0),input("Frequency",1,0)],
    compute([vx,vy,x,y,bx,by,f]) {
      return [[vector([vx,vy])+" + ("+vector([x,y])+" − "+vector([bx,by])+") × "+n(f),
        "Position difference "+vector([x-bx,y-by])+" · scaled difference "+vector([(x-bx)*f,(y-by)*f])],
        [velocityComponent(vx,x,bx,f),velocityComponent(vy,y,by,f)]];
    }},
  {id:"position",title:"Position update",formula:"q = x + v′",
    symbols:"q is the raw flight position, x is the accepted starting position, and v′ is provisional velocity.",
    why:"Creates the ordinary flight proposal. The engine clips each coordinate and zeroes a velocity component if that coordinate crossed a boundary.",
    inputs:[input("Old X",2),input("Old Y",0),input("New velocity X",1),input("New velocity Y",0)],
    compute([x,y,vx,vy]) {
      return [[vector([x,y])+" + "+vector([vx,vy]),"X sum "+n(x)+" + "+n(vx)+" · Y sum "+n(y)+" + "+n(vy)],[move(x,vx),move(y,vy)]];
    }},
  {id:"local",title:"Local random walk",formula:"qⱼ = x★ⱼ + (2uⱼ − 1) × Ā",
    symbols:"j is the coordinate, q is the local proposal, x★ is the iteration-start best, u is an independent uniform draw per axis, and Ā is the iteration-start mean loudness.",
    why:"When the local-search draw exceeds the bat’s current pulse rate, this proposal replaces the clipped flight. It is then clipped independently.",
    inputs:[input("Best X",1),input("Best Y",0),input("X draw",0.25,0,1),input("Y draw",0.625,0,1),input("Mean loudness",1,0)],
    compute([x,y,ux,uy,mean]) {
      const offset=[perturbation(ux,mean),perturbation(uy,mean)];
      return [[vector([x,y])+" + (2 × "+vector([ux,uy])+" − 1) × "+n(mean),"Perturbation "+vector(offset)],[move(x,offset[0]),move(y,offset[1])]];
    }},
  {id:"acceptance",title:"Candidate acceptance",formula:"uₐ < A  and  F(q) < F(x)",
    symbols:"uₐ is the acceptance draw, A is current loudness, F is objective fitness, q is the bounded candidate, and x is the current position.",
    why:"Both strict comparisons must pass. Frequency and wall-adjusted velocity are retained even on rejection.",
    inputs:[input("Current fitness",1),input("Candidate fitness",0.3125),input("Loudness",1,0),input("Acceptance draw",0.25,0,1)],
    compute([current,candidate,loudness,draw]) {
      return [[n(draw)+" < "+n(loudness)+" and "+n(candidate)+" < "+n(current),
        "Loudness check "+(draw<loudness)+" · strict improvement "+(candidate<current)],
        accepted(draw,loudness,candidate,current)?"Accepted":"Rejected"];
    }},
  {id:"loudness",title:"Loudness update",formula:"A′ = α × A",
    symbols:"A is current loudness, A′ is updated loudness, and α is the decay factor in [0, 1].",
    why:"An accepted candidate updates this bat’s loudness. Loudness controls the acceptance gate and contributes to the next mean local-search scale.",
    inputs:[input("Alpha",0.9,0,1),input("Old loudness",1,0)],
    compute([alpha,a]) {return [[n(alpha)+" × "+n(a),"Retained fraction "+n(alpha)],nextLoudness(alpha,a)];}},
  {id:"pulse",title:"Pulse emission rate update",formula:"r′ = r₀ × (1 − exp(−γ × t))",
    symbols:"r′ is updated pulse rate, r₀ is the configured initial pulse value, γ is the rate coefficient, t is the one-based iteration, and exp is the natural exponential.",
    why:"Applied on acceptance. The updated r changes the threshold of later local-search decisions.",
    inputs:[input("Initial pulse rate",0.5,0,1),input("Gamma",0.5,0),input("Iteration",1,1,Number.MAX_SAFE_INTEGER,true)],
    compute([initial,gamma,t]) {
      return [[n(initial)+" × (1 − exp(−"+n(gamma)+" × "+n(t)+"))","Exponential factor "+n(Math.exp(-gamma*t))+" · complement "+n(-Math.expm1(-gamma*t))],nextPulse(initial,gamma,t)];
    }},
];

export function calculate(id,values) {
  const calculator=calculators.find(item=>item.id===id);
  if (!calculator || values.length!==calculator.inputs.length) throw RangeError("Choose a supported equation.");
  calculator.inputs.forEach(({label,min,max,integer},i)=>{
    const value=values[i];
    if (!Number.isFinite(value) || value<(min??-Infinity) || value>(max??Infinity) || (integer && !Number.isSafeInteger(value))) {
      throw RangeError(label+" must be "+(integer?"an integer":"a finite number")+(min!==undefined?" ≥ "+min:"")+(max!==undefined?" and ≤ "+max:"")+".");
    }
  });
  const [steps,result]=calculator.compute(values);
  if (typeof result!=="string" && [result].flat().some(value=>!Number.isFinite(value))) throw RangeError("The result exceeds the numerical range.");
  return {steps,result};
}

export function makeExample(traceId=1) {
  // A scripted sequence makes the two branches inspectable and repeatable.
  const draws=[.75,.5,.25, .9375,.5,.25, .5,.75,.25,.625,.25, .5,.25,.25];
  const settings={...defaults,populationSize:2,maxIterations:1,bounds:[-2,2,-2,2],gamma:.5};
  const engine=new BatAlgorithm(settings,()=>draws.shift());
  const initial=engine.initialize();
  const final=engine.step(traceId);
  return {settings,initial,final,trace:engine.trace};
}


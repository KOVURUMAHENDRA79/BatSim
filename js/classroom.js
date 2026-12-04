import { defaults, presets } from "./algorithm-config.js";

export const questions=[
  ["What inspired the Bat Algorithm?",["Bird migration","Bat echolocation","Plant growth","Ant trail following"],1,"The method abstracts aspects of how echolocating bats search."],
  ["How do echolocating bats obtain information about their surroundings?",["By measuring starlight","By sensing unrelated radio signals","By listening for returning echoes","By counting wingbeats"],2,"Echoes from emitted calls carry information about nearby objects."],
  ["How does BatSim initialize positions?",["At the global optimum","Along a diagonal","At the center of the bounds","With independent draws within each axis interval"],3,"Each coordinate is sampled within its own bounds. Initial velocity is zero."],
  ["How is iteration frequency generated?",["Interpolate between configured bounds using a random draw","Reuse the current fitness","Always take the upper bound","Divide loudness by the iteration"],0,"BatSim computes f_min + (f_max − f_min) × β."],
  ["How does BatSim calculate provisional velocity?",["Ignore previous velocity","Add the frequency-scaled difference from the best to previous velocity","Set velocity equal to frequency","Subtract the current fitness from the position"],1,"The displacement term is (current position − iteration-start best) × frequency, per axis."],
  ["How is the raw flight position obtained?",["By multiplying velocity by the objective","By replacing position with the best","By adding provisional velocity to the old position","By taking the average position"],2,"The raw flight is x + v. A boundary crossing clips the coordinate and zeros the corresponding stored velocity."],
  ["What scales the local random walk?",["Maximum iteration count","Worst fitness","The number of bats","Iteration-start mean loudness"],3,"Each axis independently multiplies a centered draw by the mean loudness."],
  ["When is a bat’s loudness multiplied by alpha?",["When its candidate is accepted","Every time the clock updates","Only when a candidate is rejected","Only before initialization"],0,"The accepted branch updates loudness as α × A."],
  ["When does BatSim attempt local search for a bat?",["When a uniform draw is below its pulse rate","When a uniform draw exceeds its current pulse rate","Whenever frequency is zero","After the last iteration only"],1,"The branch condition is draw > current pulse rate."],
  ["Which candidate passes acceptance?",["Any candidate with bounded coordinates","A candidate with equal fitness and a low draw","A strictly better candidate whose draw is below loudness","The highest-fitness candidate"],2,"Both the strict fitness improvement and the loudness gate must pass."],
  ["What does the objective function do?",["Choose the random seed","Set the population size","Determine animation speed","Assign a score to a candidate"],3,"BatSim evaluates candidate quality using the selected objective and minimizes the score."],
  ["Which statement describes a local minimum?",["It is best within a neighborhood","It must equal the global minimum","It is the worst point in the domain","It always lies on a boundary"],0,"A local minimum is best nearby. Better points may exist farther away."],
  ["Which mechanism exemplifies local exploitation in BatSim?",["Growing the search bounds","Sampling around the iteration-start best","Increasing the playback speed","Clearing the convergence chart"],1,"The local walk samples a neighborhood of the best reference to refine a promising region."],
  ["What can a flat historical best curve establish?",["All bats have identical coordinates","The next run will follow the same path","The run recorded no strict best improvement in that interval","The global optimum is guaranteed"],2,"A plateau reports observed progress. It supplies no proof about unseen points."],
  ["Which statement balances a benefit and limitation of the method?",["Derivatives are required and outcomes are always exact","Every seed produces the same outcome","It always beats particle swarm optimization","It can search without gradients, and outcomes may vary with settings and seeds"],3,"Derivative-free search can be useful, with performance depending on the problem and experimental conditions."],
];

export function quizScore(answers) {
  const incorrect=questions.flatMap((question,i)=>answers[i]===question[2]?[]:[i]);
  return {correct:questions.length-incorrect.length,incorrect,percent:(questions.length-incorrect.length)/questions.length*100};
}

const demos=[
  ["A. Basic convergence","sphere","Quick Classroom Demo","Follow initialization, proposals, scoring, and historical best.","Use a heatmap and pause after a few steps. Compare accepted positions with the convergence curve.","Sphere has one broad basin. Improvement can plateau before the origin.","heatmap"],
  ["B. Local minima","rastrigin","Broad Search Configuration","Recognize distinct basins on a multimodal objective.","Use heatmap and contours. Change the fixed seed across runs and compare where the best points settle.","Several runs may settle in different basins. Compare fitness alongside coordinates.","both"],
  ["C. Difficult search landscapes","rosenbrock","Refinement-Oriented Configuration","Distinguish entering the valley from finding its minimum.","Use contours or switch to the 3D landscape. Watch how the best point moves relative to (1, 1).","A long curved valley can make coordinate accuracy improve slowly.","contours"],
  ["D. Exploration and exploitation","rastrigin","Standard Configuration","Relate frequency, loudness, pulse rate, alpha, and gamma to proposals and acceptance.","Use a heatmap and trails. Compare local-search share and acceptance while varying one advanced parameter at a time.","Frequency scales velocity. Mean loudness scales local walks, alpha controls loudness decay, and gamma shapes pulse updates. The current pulse rate determines the threshold for local search.","heatmap"],
];

function node(tag,text) {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
const get=id=>document.getElementById(id);

export function setupClassroom(loadDemo) {
  for(const [title,objective,preset,goal,observe,expect,visual] of demos) {
    const card=node("article");card.className="learning-card demo-card";
    const load=node("button","Load demonstration");load.className="plot-tool";load.type="button";
    load.setAttribute("aria-label","Load demonstration "+title);
    load.onclick=()=>{
      const feedback=get("demo-feedback");
      try {
        loadDemo({...defaults,...presets[preset],objective},visual);
        feedback.textContent=title+" loaded. Start or step in the simulator.";
      } catch(error) {feedback.textContent=error.message;}
    };
    card.append(node("h3",title),node("p",goal),node("p","Configuration · "+preset),node("p",observe),node("p",expect),load);
    get("demo-cards").append(card);
  }

  const panel=get("quiz-question"), next=get("quiz-next"), progress=get("quiz-progress"), feedback=get("quiz-feedback"), review=get("quiz-review");
  let index=0, answers=[];
  function render(moveFocus=false) {
    review.hidden=true;review.open=false;feedback.textContent="";
    next.hidden=index===questions.length;
    if(index===questions.length) {
      panel.hidden=true;
      const {correct,incorrect,percent}=quizScore(answers);
      progress.textContent=correct+" of "+questions.length+" correct · "+percent.toFixed(1)+"%";
      progress.tabIndex=-1;progress.focus();
      review.hidden=!incorrect.length;
      review.querySelector("ol").replaceChildren(...incorrect.map(i=>{
        const [prompt,choices,correctIndex,explanation]=questions[i];
        return node("li",prompt+" Your answer was “"+choices[answers[i]]+"”. Correct answer · "+choices[correctIndex]+". "+explanation);
      }));
      return;
    }
    panel.hidden=false;
    next.disabled=true;
    next.textContent=index===questions.length-1?"See results":"Next question";
    const [prompt,choices,correct,explanation]=questions[index];
    progress.textContent="Question "+(index+1)+" of "+questions.length;
    panel.replaceChildren(node("legend",prompt));
    choices.forEach((choice,i)=>{
      const option=node("button",choice);
      option.type="button";option.className="plot-tool quiz-option";
      option.onclick=()=>{
        answers[index]=i;
        const choices=[...panel.querySelectorAll("button")];
        choices.forEach((button,j)=>{
          button.disabled=true;
          if(j===correct) button.classList.add("quiz-correct");
          if(j===i && i!==correct) button.classList.add("quiz-incorrect");
        });
        feedback.textContent=(i===correct?"Correct. ":"Incorrect. Correct answer · "+choices[correct].textContent+". ")+explanation;
        next.disabled=false;next.focus();
      };
      panel.append(option);
    });
    if(moveFocus) panel.querySelector("button").focus();
  }
  next.onclick=()=>{if(answers[index]!==undefined){index++;render(true);}};
  get("quiz-retry").onclick=()=>{index=0;answers=[];render(true);};
  render();
}


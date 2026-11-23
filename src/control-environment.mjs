// Minimal training/evaluation interface. No trained model is bundled.
import {Simulation,DT} from './engine.mjs';
export class ControlEnvironment {
 constructor(options={}){this.options={...options,policy:'baseline'};this.reset();}
 reset(seed=this.options.seed??2340){this.sim=new Simulation({...this.options,seed});this.transitions=[];return this.sim.observe();}
 step(action={}){const s=this.sim,before=s.metrics();if(action.gates)s.requestGates(action.gates,'external-controller');if(action.escalators)s.requestEscalators(action.escalators);
  const until=Math.min(s.t+30,s.c.duration);while(s.t<until)s.step();const after=s.metrics();
  // All-person waiting prevents hiding congestion by leaving agents unfinished.
  const reward=(after.completed-before.completed)-(after.totalWaiting-before.totalWaiting)/60-.25*(after.switches-before.switches);
  const result={observation:s.observe(),reward,done:s.t>=s.c.duration,info:{completed:after.completed,unfinished:after.unfinished,totalWaiting:after.totalWaiting}};
  this.transitions.push({state:before,action:structuredClone(action),...result});return result;
 }
}

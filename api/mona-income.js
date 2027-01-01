import {incomeHook} from '../server/mona-income.js';
export async function POST(request){return incomeHook(request)}

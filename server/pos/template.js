import {readFileSync} from 'node:fs';

// Resolve relative to this module, independent of the serverless working directory.
export const template=readFileSync(new URL('./preview.html',import.meta.url),'utf8');
if(!template.includes('/*MODEL*/null'))throw Error('POS_TEMPLATE_INVALID');

import {greet, farewell} from './greeting.js';
import booking from './object.js';

import counter from './class.js';

const Counter = new counter();

console.log(Counter.getvalue()); // output: 0
Counter.increment();
console.log(Counter.getvalue()); // output: 1

const name = 'Lynda';
console.log(greet(name));
console.log("\n");
console.log(farewell(name));
console.log("\n");
console.log(booking.get('De5fed'));

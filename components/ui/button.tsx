"use client";
import type { ReactNode,MouseEventHandler } from "react";
import { motion,useReducedMotion } from "motion/react";
type Props={
 children:ReactNode;tone?:"dark"|"saffron"|"light"|"outline";className?:string;
 disabled?:boolean;type?:"button"|"submit"|"reset";onClick?:MouseEventHandler<HTMLButtonElement>;
 "aria-label"?:string;title?:string;name?:string;value?:string|number;
};
const styles:Record<NonNullable<Props["tone"]>,string>={
 dark:"bg-[#1b1410] text-[#fffdf8] hover:bg-[#35271d]",
 saffron:"bg-[#ffb703] text-[#1b1410] hover:bg-[#ffc52b]",
 light:"bg-[#fffdf8] text-[#1b1410] hover:bg-white",
 outline:"border border-[#1b1410]/15 bg-transparent text-[#1b1410] hover:bg-[#1b1410]/5"
};
export function Button({children,tone="dark",className="",disabled,...props}:Props){
 const reduceMotion=useReducedMotion();
 return <motion.button whileTap={reduceMotion||disabled?undefined:{scale:.98}} disabled={disabled}
  className={"inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 "+styles[tone]+" "+className} {...props}>{children}</motion.button>;
}

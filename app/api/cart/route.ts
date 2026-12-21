import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/src/server/auth/session";
import { viewCart,addToCart } from "@/src/server/domain/cart";
export const runtime="nodejs";
export async function GET(){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 try{return NextResponse.json(await viewCart(user.id));}
 catch{return NextResponse.json({error:{code:"INTERNAL_ERROR"}},{status:500});}
}
const schema=z.object({
 dish_id:z.string().min(1),quantity:z.number().int().min(1).max(20).optional(),
 mode:z.enum(["add","set","remove","replace"]).default("add"),
 replace_dish_id:z.string().nullable().optional(),replace_cart:z.boolean().default(false)
});
export async function PATCH(request:Request){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const parsed=schema.safeParse(await request.json());
 if(!parsed.success)return NextResponse.json({error:{code:"VALIDATION_ERROR",message:parsed.error.issues[0]?.message}},{status:400});
 try{return NextResponse.json(await addToCart(user.id,parsed.data));}
 catch(error){
  const code=error&&typeof error==="object"&&"code"in error?String(error.code):"INTERNAL_ERROR";
  return NextResponse.json({error:{code,message:error instanceof Error?error.message:"Cart update failed."}},{status:409});
 }
}

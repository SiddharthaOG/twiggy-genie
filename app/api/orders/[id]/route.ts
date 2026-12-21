import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth/session";
import { trackOrder,cancelOrder } from "@/src/server/domain/orders";
export const runtime="nodejs";
type Context={params:Promise<{id:string}>};
export async function GET(_request:Request,{params}:Context){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const {id}=await params;
 try{return NextResponse.json(await trackOrder(user.id,id));}
 catch(error){const code=error&&typeof error==="object"&&"code"in error?String(error.code):"INTERNAL_ERROR";return NextResponse.json({error:{code,message:error instanceof Error?error.message:"Order lookup failed."}},{status:code==="NOT_FOUND"?404:500});}
}
export async function DELETE(_request:Request,{params}:Context){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const {id}=await params;
 try{return NextResponse.json(await cancelOrder(user.id,id));}
 catch(error){const code=error&&typeof error==="object"&&"code"in error?String(error.code):"INTERNAL_ERROR";return NextResponse.json({error:{code,message:error instanceof Error?error.message:"Cancellation failed."}},{status:409});}
}

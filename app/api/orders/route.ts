import { NextResponse } from "next/server";
import { desc,eq } from "drizzle-orm";
import { getSessionUser } from "@/src/server/auth/session";
import { getDb } from "@/src/server/db/client";
import { orders,restaurants } from "@/src/server/db/schema";
import { trackOrder } from "@/src/server/domain/orders";
export const runtime="nodejs";
export async function GET(){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const rows=await getDb().select({id:orders.id,total:orders.total,placedAt:orders.placedAt,restaurantName:restaurants.name})
 .from(orders).innerJoin(restaurants,eq(restaurants.id,orders.restaurantId)).where(eq(orders.userId,user.id)).orderBy(desc(orders.placedAt)).limit(30);
 const result=await Promise.all(rows.map(async row=>({...row,tracking:await trackOrder(user.id,row.id)})));
 return NextResponse.json({orders:result});
}

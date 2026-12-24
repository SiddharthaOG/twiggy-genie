import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/src/server/auth/session";
import { getDb } from "@/src/server/db/client";
import { profiles } from "@/src/server/db/schema";
import { normalizeAllergens,normalizeCity,normalizeDiet,SUPPORTED_CITIES } from "@/src/server/db/dataset-map";
import { getCityCenter } from "@/src/server/domain/location";
export const runtime="nodejs";
export async function GET(){
 const user=await getSessionUser(); if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const [profile]=await getDb().select().from(profiles).where(eq(profiles.userId,user.id)).limit(1);
 if(!profile)return NextResponse.json({error:{code:"PROFILE_REQUIRED"}},{status:404});
 return NextResponse.json(profile);
}
const schema=z.object({
 address:z.string().trim().max(300).nullable().optional(),
 city:z.string().trim().min(1).max(80).optional(),
 diet:z.enum(["veg","jain","eggetarian","nonveg"]).optional(),
 allergens:z.array(z.string().min(1).max(80)).optional(),
 budget:z.number().int().nonnegative().max(100000).optional(),
 language:z.enum(["en","hinglish","hi","auto"]).optional()
});
export async function PATCH(request:Request){
 const user=await getSessionUser(); if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const parsed=schema.safeParse(await request.json());
 if(!parsed.success)return NextResponse.json({error:{code:"VALIDATION_ERROR",message:parsed.error.issues[0]?.message}},{status:400});
 const v=parsed.data, update:Record<string,unknown>={updatedAt:new Date()};
 if(v.address!==undefined)update.address=v.address;
 if(v.diet!==undefined)update.diet=normalizeDiet(v.diet);
 if(v.allergens!==undefined)update.allergens=normalizeAllergens(v.allergens);
 if(v.budget!==undefined)update.defaultBudget=v.budget;
 if(v.language!==undefined)update.language=v.language;
 if(v.city!==undefined){
  const city=normalizeCity(v.city);
  if(!SUPPORTED_CITIES.includes(city as typeof SUPPORTED_CITIES[number]))return NextResponse.json({error:{code:"NOT_SERVICEABLE"}},{status:400});
  const center=await getCityCenter(city); if(!center)return NextResponse.json({error:{code:"DATASET_NOT_SEEDED"}},{status:503});
  update.city=city;update.lat=center.lat;update.lng=center.lng;
 }
 const [profile]=await getDb().update(profiles).set(update).where(eq(profiles.userId,user.id)).returning();
 return NextResponse.json(profile);
}

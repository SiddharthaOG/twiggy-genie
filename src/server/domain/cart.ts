import { and,eq,sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { carts,cartItems,conversations,dishes,restaurants,type EffectiveConstraints } from "../db/schema";
import { loadProfile } from "./user-context";
import { normalizeAllergens } from "../db/dataset-map";
import { calculateEta, haversineKm } from "./location";
import { assertDishAllowed,DomainError,mergeConstraints } from "./policy";
import { restaurantIsOpenNow,type VegType } from "../db/dataset-map";
import type { RequestConstraints } from "../chat/request-constraints";

const safeName=(value:string)=>value.replace(/[\u0000-\u001f\u007f]/g,"").slice(0,80);

export async function viewCart(userId:string){
 const profile=await loadProfile(userId);
 const [cart]=await getDb().select().from(carts).where(and(eq(carts.userId,userId),eq(carts.status,"ACTIVE"))).limit(1);
 if(!cart)return {
  cart:{id:null,restaurant_id:null,restaurant:null,items:[],subtotal:0,delivery_fee:0,total:0},
  effective_constraints:{diet:profile.diet,exclude_allergens:profile.allergens},eta_minutes:null,is_orderable:false
 };
 const items=await getDb().select({
  dishId:dishes.id,name:dishes.name,quantity:cartItems.quantity,unitPrice:cartItems.unitPrice,
  allergens:dishes.allergens,vegType:dishes.vegType,jainFriendly:dishes.jainFriendly,prepMinutes:dishes.prepMinutes
 }).from(cartItems).innerJoin(dishes,eq(dishes.id,cartItems.dishId)).where(eq(cartItems.cartId,cart.id));
 const [restaurant]=cart.restaurantId?await getDb().select().from(restaurants).where(eq(restaurants.id,cart.restaurantId)).limit(1):[];
 const subtotal=items.reduce((sum,item)=>sum+item.unitPrice*item.quantity,0);
 const constraints=mergeConstraints(profile,cart.constraints as EffectiveConstraints,undefined);
 const isOrderable=Boolean(restaurant&&restaurantIsOpenNow({is_open:restaurant.isOpen,open_hours:restaurant.openHours}));
 const etaMinutes=restaurant&&items.length?calculateEta(Math.max(...items.map(item=>item.prepMinutes)),haversineKm(profile.lat,profile.lng,restaurant.lat,restaurant.lng)):null;
 return {
  cart:{
   id:cart.id,restaurant_id:cart.restaurantId,
   restaurant:restaurant?{id:restaurant.id,name:safeName(restaurant.name),cuisine:restaurant.cuisine}:null,
   items:items.map(item=>({
    dish_id:item.dishId,name:safeName(item.name),quantity:item.quantity,unit_price:item.unitPrice,
    allergens:normalizeAllergens(item.allergens),veg_type:item.vegType,veg:item.vegType==="veg",jain_friendly:item.jainFriendly
   })),
   subtotal,delivery_fee:0,total:subtotal
  },
  effective_constraints:{
   diet:constraints.diet,exclude_allergens:constraints.exclude_allergens,
   max_total:constraints.max_total,max_eta_minutes:constraints.max_eta_minutes
  },eta_minutes:etaMinutes,is_orderable:isOrderable
 };
}

export type AddToCartInput={
 dish_id:string;quantity?:number;mode?:"add"|"set"|"remove"|"replace";
 replace_dish_id?:string|null;replace_cart?:boolean;constraints?:EffectiveConstraints;
 request_constraints?:RequestConstraints;
};

export async function addToCart(userId:string,input:AddToCartInput,conversationId:string|null=null){
 const profile=await loadProfile(userId);
 const mode=input.mode??"add",quantity=input.quantity??1;
 const db=getDb();
 await db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${userId}))`);
  let [cart]=await tx.select().from(carts).where(and(eq(carts.userId,userId),eq(carts.status,"ACTIVE"))).limit(1);
  if(cart){
   await tx.execute(sql`SELECT id FROM carts WHERE id=${cart.id} FOR UPDATE`);
   [cart]=await tx.select().from(carts).where(eq(carts.id,cart.id)).limit(1);
  }
  const [dish]=await tx.select().from(dishes).where(eq(dishes.id,input.dish_id)).limit(1);
  if(!dish)throw new DomainError("DISH_NOT_FOUND","Dish does not exist.");
  const [restaurant]=await tx.select().from(restaurants).where(eq(restaurants.id,dish.restaurantId)).limit(1);
  if(!restaurant)throw new DomainError("RESTAURANT_NOT_FOUND","Restaurant does not exist.");
  if(restaurant.city!==profile.city)throw new DomainError("NOT_SERVICEABLE","Restaurant is outside the profile city.",{city:profile.city,restaurantName:safeName(restaurant.name)});
  if(mode!=="remove"&&!restaurantIsOpenNow({is_open:restaurant.isOpen,open_hours:restaurant.openHours})){
   throw new DomainError("RESTAURANT_CLOSED","This restaurant is not accepting orders right now.",{restaurantName:safeName(restaurant.name)});
  }
  const effective=mergeConstraints(profile,cart?.constraints as EffectiveConstraints|undefined,input.constraints);
  const effectiveMaxTotal=input.request_constraints?.max_total??effective.max_total;
  const effectiveMaxEta=input.request_constraints?.max_eta_minutes??effective.max_eta_minutes;
  if(mode!=="remove")assertDishAllowed({name:safeName(dish.name),vegType:dish.vegType as VegType,jainFriendly:dish.jainFriendly,allergens:dish.allergens,price:dish.price},effective,input.request_constraints);
  if(mode!=="remove"&&(!Number.isInteger(quantity)||quantity<1||quantity>20)){
   throw new DomainError("QUANTITY_INVALID","Quantity must be between 1 and 20.");
  }

  if(mode==="replace"){
   if(!input.replace_dish_id)throw new DomainError("REPLACE_TARGET_REQUIRED","Choose the cart item to replace.");
   if(!cart)throw new DomainError("CART_ITEM_NOT_FOUND","The cart is empty.");
   const [oldItem]=await tx.select({id:cartItems.id,dishId:cartItems.dishId}).from(cartItems).where(and(
    eq(cartItems.cartId,cart.id),eq(cartItems.dishId,input.replace_dish_id)
   )).limit(1);
   if(!oldItem)throw new DomainError("CART_ITEM_NOT_FOUND","The item to replace is not in the cart.");
   const [oldDish]=await tx.select().from(dishes).where(eq(dishes.id,oldItem.dishId)).limit(1);
   if(!oldDish||oldDish.restaurantId!==dish.restaurantId)throw new DomainError("CART_RESTAURANT_MISMATCH","Replacement dishes must belong to the same restaurant.",{dishName:safeName(dish.name),restaurantName:safeName(restaurant.name)});
   await tx.delete(cartItems).where(eq(cartItems.id,oldItem.id));
  }

  if(cart?.restaurantId&&cart.restaurantId!==restaurant.id){
   if(!input.replace_cart)throw new DomainError("CART_RESTAURANT_MISMATCH","A cart can contain dishes from one restaurant only.",{dishName:safeName(dish.name),restaurantName:safeName(restaurant.name)});
   await tx.delete(cartItems).where(eq(cartItems.cartId,cart.id));
  }
  if(!cart){
   if(mode==="remove")throw new DomainError("CART_ITEM_NOT_FOUND","The cart is empty.");
   const [created]=await tx.insert(carts).values({
    userId,restaurantId:restaurant.id,conversationId,status:"ACTIVE",
    constraints:effective
   }).returning();
   cart=created;
  }else{
   await tx.update(carts).set({
    restaurantId:restaurant.id,conversationId:conversationId??cart.conversationId,
    constraints:effective,updatedAt:new Date()
   }).where(eq(carts.id,cart.id));
  }

  const [existing]=await tx.select().from(cartItems).where(and(
   eq(cartItems.cartId,cart.id),eq(cartItems.dishId,dish.id)
  )).limit(1);
  if(mode==="remove"){
   if(!existing)throw new DomainError("CART_ITEM_NOT_FOUND","That dish is not in the cart.");
   await tx.delete(cartItems).where(eq(cartItems.id,existing.id));
  }else if(mode==="set"){
   if(existing)await tx.update(cartItems).set({quantity,unitPrice:dish.price}).where(eq(cartItems.id,existing.id));
   else await tx.insert(cartItems).values({cartId:cart.id,dishId:dish.id,quantity,unitPrice:dish.price});
  }else{
   const next=(existing?.quantity??0)+quantity;
   if(next>20)throw new DomainError("QUANTITY_INVALID","Cart quantity cannot exceed 20 per dish.");
   if(existing)await tx.update(cartItems).set({quantity:next,unitPrice:dish.price}).where(eq(cartItems.id,existing.id));
   else await tx.insert(cartItems).values({cartId:cart.id,dishId:dish.id,quantity,unitPrice:dish.price});
  }

  const [subtotalRow]=await tx.select({
   subtotal:sql<number>`coalesce(sum(${cartItems.quantity} * ${cartItems.unitPrice}),0)::int`
  }).from(cartItems).where(eq(cartItems.cartId,cart.id));
  if(effectiveMaxTotal!==undefined&&Number(subtotalRow?.subtotal??0)>effectiveMaxTotal){
   throw new DomainError("BUDGET_EXCEEDED","The cart total exceeds the budget stated for this order.",{dishName:safeName(dish.name),amount:Number(subtotalRow?.subtotal??0),budget:effectiveMaxTotal});
  }
  if(mode!=="remove"&&effectiveMaxEta!==undefined){
   const eta=calculateEta(dish.prepMinutes,haversineKm(profile.lat,profile.lng,restaurant.lat,restaurant.lng));
   if(eta>effectiveMaxEta)throw new DomainError("ETA_EXCEEDED","The estimated delivery time exceeds your requested maximum.",{dishName:safeName(dish.name),amount:eta,budget:effectiveMaxEta});
  }

  const pendingConversationId=conversationId??cart.conversationId;
  if(pendingConversationId){
   await tx.update(conversations).set({
    state:"IDLE",pendingConfirmationId:null,pendingCartHash:null,
    pendingRequiresHighValue:false,pendingAcknowledgements:[],updatedAt:new Date()
   }).where(and(eq(conversations.id,pendingConversationId),eq(conversations.userId,userId)));
  }
 });
 return viewCart(userId);
}

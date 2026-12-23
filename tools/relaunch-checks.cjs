const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeProduct,findProduct}=require('../netlify/lib/catalog');
const {renderProductPage}=require('../netlify/functions/product-page');
const fixture={id:'fixture',title:'Faith Shirt',description:'A sample test shirt',visible:true,tags:['shirt'],options:[{name:'Color',type:'color',values:[{id:1,title:'Black'},{id:2,title:'White'}]},{name:'Size',type:'size',values:[{id:3,title:'M'},{id:4,title:'L'}]}],images:[{src:'https://images.example/black.jpg',variant_ids:[11]},{src:'https://images.example/white.jpg',variant_ids:[12]}],variants:[{id:11,title:'Black / M',price:2500,sku:'B-M',options:[1,3],is_enabled:true,is_available:true},{id:12,title:'White / M',price:2800,sku:'W-M',options:[2,3],is_enabled:true,is_available:true},{id:13,title:'White / L',price:2800,options:[2,4],is_enabled:true,is_available:true},{id:14,title:'Black / L',price:2500,options:[1,4],is_enabled:true,is_available:false}]};
const product=normalizeProduct(fixture);
test('supplier variant images match exact variant, then a verified same-color size, never another color',()=>{
  assert.equal(product.variants[0].image,'https://images.example/black.jpg');assert.equal(product.variants[0].imageMatch,'exact');
  assert.equal(product.variants[1].image,'https://images.example/white.jpg');
  assert.equal(product.variants[2].image,'https://images.example/white.jpg');assert.equal(product.variants[2].imageMatch,'color');
  const noWhite=normalizeProduct({...fixture,images:[fixture.images[0]]});
  assert.equal(noWhite.variants[1].image,null);assert.equal(noWhite.variants[1].imageMatch,'none');
  const mixed=normalizeProduct({...fixture,images:[{src:'https://images.example/both.jpg',variant_ids:[11,12]}]});
  assert.ok(mixed.variants.every(v=>v.image===null),'an image tied to two colors proves neither');
});
test('single-color product uses representative supplier image when no mapping exists',()=>{const p=normalizeProduct({...fixture,variants:[fixture.variants[0]],images:[{src:'https://images.example/black.jpg'}]});assert.equal(p.variants[0].image,'https://images.example/black.jpg');});
test('invalid ID and malformed URL do not substitute a different product',()=>{assert.equal(findProduct([product], product.slug+'--wrong'),null);assert.equal(findProduct([product],'%ZZ'),null);});
test('variant landing has selected price and image',()=>{const page=renderProductPage(product,12,[product]);assert.match(page,/product:price:amount" content="28\.00"/);assert.match(page,/white\.jpg/);assert.match(page,/window\.__cfSelectedVariant=12/);});
test('feed sends only in-stock variants with verified images',async()=>{process.env.PRINTIFY_API_KEY='fixture';process.env.PRINTIFY_SHOP_ID='fixture';global.fetch=async()=>({ok:true,json:async()=>({data:[fixture],last_page:1})});const {handler}=require('../netlify/functions/merchant-feed');const result=await handler({httpMethod:'GET'});assert.equal(result.statusCode,200);assert.match(result.body,/<g:id>fixture-11<\/g:id>/);assert.match(result.body,/<g:id>fixture-12<\/g:id>/);assert.match(result.body,/fixture-13<\/g:id>[\s\S]*?white\.jpg/);assert.doesNotMatch(result.body,/fixture-14/);assert.match(result.body,/<g:image_link>https:\/\/images.example\/white.jpg<\/g:image_link>/);});

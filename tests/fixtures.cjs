// A Printify-shaped catalog built from the live store's real products, option
// ids, variant ids, prices and stock (snapshot taken 2026-12-23).
// `variant_ids` is the one part the public API does not expose. It is rebuilt
// here from the variant id in each mockup URL plus its same-color sizes.
const raw = `6a7fa2ef91b63b6be306c5d8|103550,3227,18.874,1;103536,3227,18.928,1;103522,3227,873.18,1;103890,3227,929.18,1;103529,3227,876.18,1;103883,3227,902.18,1;103515,3227,18.631,1;103886,3085,1546.929,1;103519,3085,873.1547,1;103545,3085,874.1545,1;103889,3085,929.1549,1;103533,3085,928.1547,1;103535,3085,928.1549,1;103882,3085,902.1549,1;103880,3085,902.1547,1;103878,3085,902.1545,1;103549,3085,874.1549,1;103513,3085,1548.631,1;103525,3085,876.1546,1;103546,3085,874.1546,1;103531,3085,928.1545,1;103524,3085,876.1545,1;103526,3085,1547.876,1;103518,3085,1546.873,1;103521,3085,1549.873,1;103885,3085,929.1545,1;103881,3085,1548.902,1;103532,3085,928.1546,1;103879,3085,902.1546,1;103511,3085,631.1546,1;103520,3085,873.1548,1;103512,3085,631.1547,1;103887,3085,929.1547,1;103510,3085,631.1545,1;103548,3085,1548.874,1;103517,3085,1545.873,1;103528,3085,1549.876,1;103534,3085,1548.928,1;103514,3085,631.1549,1;103547,3085,874.1547,1;103527,3085,876.1548,1;103888,3085,929.1548,1;103530,3555,876.19,1;103884,3555,902.19,1;103523,3555,873.19,1;103551,3555,874.19,1;103516,3555,631.19,1;103891,3555,929.19,1;103537,3555,928.19,1
6a74ff3f66dc31920b0a8001|288213,3431,9847.15993,1;288218,3431,9439.15993,1;288219,3431,9311.15993,1;288220,3431,9516.15993,1;288226,3431,9640.15993,0
6a74fe84b45d1bdfb40611ff|288213,1887,9847.15993,1;288218,1887,9439.15993,1;288219,3431,9311.15993,1;288220,1887,9516.15993,1;288226,1887,9640.15993,0
6a432bd03382d356080636be|95175,3099,21.521,1;38219,2199,18.521,1;42120,3099,19.521,1;66211,2999,20.521,1;67829,2399,521.13,1;38177,2299,15.521,1;38163,2299,14.521,1;38205,2299,521.17,1;38191,2299,16.521,1
6a432a94a19392bba5093566|33841,1951,14.521,1;33867,1951,16.521,1;33854,1951,521.15,1;33880,1951,521.17,1;33893,2247,18.521,1
6a432a36f59def74d40954f2|12102,2099,14.521,1;12103,2099,521.17,1;12100,2099,521.16,1;12101,2099,521.15,1;12104,2199,18.521,1;12105,2599,521.19,1;24031,2699,20.521,1;24164,2799,21.521,1
6a43291780b206a88b0fea4f|95175,3099,21.521,1;38219,2199,18.521,1;42120,3099,19.521,1;66211,2999,20.521,1;67829,2399,521.13,1;38177,2299,15.521,1;38163,2299,14.521,1;38205,2299,521.17,1;38191,2299,16.521,1
6a431946030b9049f40d7dc5|84650,2331,3739.2104,1
6a430955320ca5d98d05f733|95175,3099,21.521,1;38219,2199,18.521,1;42120,3099,19.521,1;66211,2999,20.521,1;67829,2399,521.13,1;38177,2299,15.521,1;38163,2299,14.521,1;38205,2299,521.17,1;38191,2299,16.521,1`;
const tee = 'size/Clothing sizes:13=XS=,14=S=,15=M=,16=L=,17=XL=,18=2XL=,19=3XL=,20=4XL=,21=5XL= ## color/Gildan Colors:521=White=#ffffff';
const cap = 'color/Colors:9311=Black=#000000,9439=Ivory=#FFF7E7,9640=Moss=#424928,9847=Hydrangea=#b2daf3,9516=Granite=#8A8E90 ## size/Sizes:15993=Adjustable=';
const teeImgs = '38191/127670/~folded-2 38191/127673/~lifestyle 38191/97992/~front 38191/97993/~back';
const care = 'Care instructions<br/>- Machine wash: cold (max 30C or 90F)<br/>- Tumble dry: low heat<br/>';
const meta = {
  '6a7fa2ef91b63b6be306c5d8': ['Faith Over Fear Tee | Christian Cross Typography, Gold Foil Text', 'T-shirts', 'size/Sizes:1545=XS=,1546=S=,1547=M=,1548=L=,1549=XL=,18=2XL=,19=3XL= ## color/Colors:874=White=#FFFFFF,928=Soft Pink=#FFEAE5,873=Black=#000000,929=Natural=#FFF8EA,876=Dark Grey=#2A2930,902=Forest=#20362f,631=Athletic Heather=#C7C7C5',
    // White set as served live, then the same cameras for the other colors.
    '103548/100285/~front 103548/138545/~front-collar-closeup 103548/100286/~back 103548/100476/~person-1-front 103548/100477/~person-1-back 103548/100478/~person-2-front 103520/100285/~front 103520/100286/~back 103534/100285/~front 103888/100285/~front 103527/100285/~front 103881/100285/~front 103513/100285/~front'],
  '6a74ff3f66dc31920b0a8001': ['Scripture Is My Therapy Cap | Embroidered Religious Baseball Hat', 'Hats', cap, '288219/128148/~front 288226/128148/~front 288220/128148/~front 288218/128148/~front 288213/128148/~front'],
  '6a74fe84b45d1bdfb40611ff': ['Prayer Is My Therapy hat | Embroidered Christian cap, Faith Baseball Hat', 'Hats', cap, '288219/128148/~front 288218/128148/~front 288226/128148/~front 288213/128148/~front 288220/128148/~front'],
  '6a432bd03382d356080636be': ['Built by Faith T-Shirt | Christian Inspirational Tee', 'T-shirts', tee, teeImgs],
  '6a432a94a19392bba5093566': ['Built by Faith T-Shirt | Christian Cross Typography, Inspirational Faith Shirt', 'T-shirts', tee, '33867/101402/~front 33867/101403/~back 33867/102127/~front-collar-closeup 33867/118009/~size-chart'],
  '6a432a36f59def74d40954f2': ['Pray Work Repeat tee | Christian faith shirt, gold typography, cross design', 'T-shirts', tee, '12100/92570/~front 12100/92571/~back 12100/102005/~front-2 12100/102006/~back-2'],
  '6a43291780b206a88b0fea4f': ['I Thought It Was Over God T-Shirt | Inspirational Faith Typography', 'T-shirts', tee, teeImgs],
  '6a431946030b9049f40d7dc5': ['Jesus Saves Trucker Hat | Christian Snapback Cap', 'hat', 'color/Otto Colors:3739=Black=#1a1616 ## size/Hat sizes:2104=One size=', '84650/110578/~front 84650/110579/~side 84650/110580/~back 84650/110581/~person-1'],
  '6a430955320ca5d98d05f733': ['Work Hard God First T-Shirt | Christian Faith Tee', 'T-shirts', tee, teeImgs],
};

// Printify blueprint (the blank it is printed on) and the listing's own feature lines.
const listing = {
  '6a7fa2ef91b63b6be306c5d8': [1382, ["100% combed and ring-spun cotton (color-dependent fiber blends)", "Relaxed, oversized boxy fit with dropped shoulders", "Medium weight fabric (6.0 oz/yd² / 170 g/m²) for structure and comfort"]],
  '6a74ff3f66dc31920b0a8001': [null, ["Made from 100% enzyme-washed cotton twill with a brushed finish"]],
  '6a74fe84b45d1bdfb40611ff': [null, ["100% enzyme-washed cotton twill (8.5 oz) for a soft, durable hand"]],
  '6a432bd03382d356080636be': [145, ["100% ring-spun cotton (lightweight 153 g/m²) for a soft, smooth hand"]],
  '6a432a94a19392bba5093566': [null, ["100% ringspun cotton (varies by color) for a soft, breathable feel.", "Lightweight 4.5 oz fabric — comfortable for layering or warm days.", "Tear-away label and true-to-size semi-fitted cut for easy, comfortable wear."]],
  '6a432a36f59def74d40954f2': [6, ["Medium-weight 100% cotton (solid colors) for year-round comfort and durability"]],
  '6a43291780b206a88b0fea4f': [145, ["100% ring-spun cotton (lightweight 153 g/m²) for soft, year-round comfort"]],
  '6a431946030b9049f40d7dc5': [null, ["Polyester foam front and nylon mesh back for comfort"]],
  '6a430955320ca5d98d05f733': [145, ["100% ring-spun cotton (lightweight 153 g/m²) for soft, year-round comfort"]],
};

const catalog = raw.split('\n').map(line => {
  const [id, vs] = line.split('|');
  const [title, tag, opts, imgs] = meta[id];
  const options = opts.split(' ## ').map(o => {
    const [, type, name, values] = /^(\w+)\/([^:]+):(.*)$/.exec(o);
    return { type, name, values: values.split(',').map(v => { const [vid, t, c] = v.split('='); return { id: Number(vid), title: t, ...(c ? { colors: [c] } : {}) }; }) };
  });
  const label = ids => ids.map(i => options.flatMap(o => o.values).find(v => v.id === i).title).join(' / ');
  const variants = vs.split(';').map(s => {
    const [vid, price, o, ok] = s.split(',');
    const ids = o.split('.').map(Number);
    return { id: Number(vid), price: Number(price), options: ids, title: label(ids), sku: 'SKU' + vid, is_enabled: true, is_available: ok === '1' };
  });
  const colorIds = options.find(o => o.type === 'color').values.map(v => v.id);
  const colorOf = v => v.options.find(i => colorIds.includes(i));
  const images = imgs.split(' ').map(s => {
    const [vid, cam, c] = s.split('/');
    const color = colorOf(variants.find(v => v.id === Number(vid)));
    return { src: `https://images-api.printify.com/mockup/${id}/${vid}/${cam}/mockup.jpg?camera_label=${c.slice(1)}`, variant_ids: variants.filter(v => colorOf(v) === color).map(v => v.id) };
  });
  return { id, title, description: `Supplier description for ${title.split(' | ')[0]} (${id.slice(-4)}), long enough to become a search description without help.<br/><br/>Product features<br/>${listing[id][1].map(b => `- ${b}<br/>`).join('')}<br/>${care}`, blueprint_id: listing[id][0], tags: [tag], options, variants, images, visible: true };
});
module.exports = { catalog };

export type Product = {
  slug: string; name: string; price: number; category: string; description: string;
  details: string[]; colors: { name: string; hex: string }[]; sizes: string[]; art: string; accent: string;
};

export const products: Product[] = [
  { slug: "heavyweight-core-tee", name: "Heavyweight Core Tee", price: 48, category: "Core", description: "A structured everyday tee cut from dense, garment-washed cotton.", details: ["240 GSM combed cotton", "Relaxed, boxy fit", "Reinforced neckline"], colors: [{name:"Ink",hex:"#171717"},{name:"Bone",hex:"#e8e1d4"},{name:"Moss",hex:"#5d624c"}], sizes: ["XS","S","M","L","XL","XXL"], art: "CORE / 01", accent: "#d7d0c3" },
  { slug: "after-hours-tee", name: "After Hours Tee", price: 54, category: "Graphics", description: "A washed black tee with an original, understated night-shift print.", details: ["220 GSM organic cotton", "Soft vintage wash", "Water-based original print"], colors: [{name:"Faded Black",hex:"#282725"},{name:"Concrete",hex:"#89847b"}], sizes: ["S","M","L","XL","XXL"], art: "02:17 AM", accent: "#b7c4c4" },
  { slug: "signal-box-tee", name: "Signal Box Tee", price: 52, category: "Graphics", description: "Crisp typography and a generous silhouette for a clean graphic statement.", details: ["230 GSM jersey", "Dropped shoulder", "Screen-printed front graphic"], colors: [{name:"Chalk",hex:"#e6e3dc"},{name:"Cobalt",hex:"#334f73"}], sizes: ["XS","S","M","L","XL"], art: "SIGNAL—FM", accent: "#d9d457" },
  { slug: "studio-pocket-tee", name: "Studio Pocket Tee", price: 46, category: "Core", description: "A utility-minded staple with a precise chest pocket and clean finish.", details: ["210 GSM cotton", "Classic fit", "Bar-tacked pocket"], colors: [{name:"Clay",hex:"#9a6151"},{name:"Natural",hex:"#dbd3c3"},{name:"Navy",hex:"#26303a"}], sizes: ["S","M","L","XL","XXL"], art: "STUDIO", accent: "#d5c1af" },
  { slug: "northline-long-sleeve", name: "Northline Long Sleeve", price: 68, category: "Long Sleeve", description: "A substantial long sleeve layer built for cooler city days.", details: ["250 GSM cotton", "Ribbed cuffs", "Oversized fit"], colors: [{name:"Graphite",hex:"#494846"},{name:"Oat",hex:"#cabfae"}], sizes: ["XS","S","M","L","XL"], art: "NORTH / LINE", accent: "#aaa9a4" },
  { slug: "form-oversized-tee", name: "Form Oversized Tee", price: 58, category: "Core", description: "Our widest cut, balanced with a slightly cropped length and heavy drape.", details: ["260 GSM cotton", "Wide, cropped fit", "Enzyme washed"], colors: [{name:"Black",hex:"#111111"},{name:"Rust",hex:"#824b37"},{name:"Stone",hex:"#aaa296"}], sizes: ["XS","S","M","L","XL","XXL"], art: "FORM_006", accent: "#caa577" },
];

export const getProduct = (slug: string) => products.find((product) => product.slug === slug);
export const formatPrice = (price: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(price);

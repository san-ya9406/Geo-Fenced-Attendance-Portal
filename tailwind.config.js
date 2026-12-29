/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {extend:{colors:{slate:{50:'#fafafa',100:'#f2f2f3',200:'#e3e4e7',300:'#c9cbd0',400:'#a3a6ad',500:'#7d8087',600:'#5a5c62',700:'#3d3e43',800:'#26272a',900:'#17171a',950:'#0b0b0c'},amber:{50:'#fffbeb',100:'#fdf3c4',200:'#f9e48f',300:'#f4d160',400:'#e8b931',500:'#d4a017',600:'#b8860b',700:'#8f6a0a',800:'#6b500a',900:'#4a380b',950:'#2a2006'},yellow:{300:'#f4d160',400:'#e8b931',500:'#d4a017'}}}},
  plugins: []
};

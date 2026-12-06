/* storage fallback: when the page is opened in a sandboxed viewer, browser storage is blocked;
   keep data in memory instead, shared with the other tabs of the site */
(function(){
  try{var t='__mod_t';window.localStorage.setItem(t,t);window.localStorage.removeItem(t);return;}catch(e){}
  var h=window,w=window;
  try{while(w.parent&&w.parent!==w){w=w.parent;void w.document;h=w;}}catch(e){}
  var m;try{m=h.__modStore||(h.__modStore={});}catch(e){m={};}
  var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;},
    setItem:function(k,v){m[k]=String(v);},removeItem:function(k){delete m[k];},clear:function(){for(var k in m)delete m[k];},
    key:function(i){return Object.keys(m)[i]||null;},get length(){return Object.keys(m).length;}};
  try{Object.defineProperty(window,'localStorage',{value:s,configurable:true});}catch(e){}
})();

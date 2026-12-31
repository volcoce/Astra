// Request/reply transport to the Android encrypted vault. It holds no state and never retries a write.
export function createNativeStorageClient(port, {timeoutMs=15000}={}) {
  if (!port || typeof port.postMessage !== 'function') throw Error('Native storage unavailable');
  const maxBytes=16*1024*1024;
  const revisionPattern=/^[0-9a-f]{64}$/;
  let pending=null, failed=false;
  const finish=(error,result,uncertain=false)=>{
    if(!pending)return;
    const {resolve,reject,timer}=pending;
    pending=null;
    clearTimeout(timer);
    if(uncertain)failed=true;
    if(error)reject(Error(error));else resolve(result);
  };
  port.onmessage=event=>{
    if(!pending||typeof event.data!=='string')return;
    if(!event.data.startsWith('v2|'+pending.id+'|'))return; // Old/foreign reply.
    const match=/^v2\|[0-9a-f]{32}\|(opened|saved|error)\|([^|]*)\|([\s\S]*)$/.exec(event.data);
    if(!match||event.data.length>maxBytes+128){finish('Native storage response invalid',null,true);return;}
    const [,kind,revision,payload]=match;
    if(kind==='error'){
      if(!['busy','size','invalid','conflict','not-ready','storage-failed'].includes(revision)||payload!==''){
        finish('Native storage response invalid',null,true);return;
      }
      finish('Native storage '+revision,null,revision==='storage-failed');return;
    }
    if(!revisionPattern.test(revision)){finish('Native storage revision invalid',null,true);return;}
    if(pending.op==='open'&&kind==='opened'){
      try{
        const split=payload.indexOf('|');
        const status=payload.slice(0,split),raw=payload.slice(split+1);
        const value=JSON.parse(raw);
        if(split<0||!['pending','ready'].includes(status)||!value||typeof value!=='object'||Array.isArray(value)||
            new TextEncoder().encode(raw).length>maxBytes)throw Error();
        finish(null,{revision,raw,status});
      }catch{finish('Native storage snapshot invalid',null,true);}
      return;
    }
    if(pending.op==='replace'&&kind==='saved'&&payload===''){
      finish(null,{revision});return;
    }
    finish('Native storage response invalid',null,true);
  };
  function request(op, suffix=''){
    if(failed)return Promise.reject(Error('Native storage recovery or reload required'));
    if(pending)return Promise.reject(Error('Native storage busy'));
    return new Promise((resolve,reject)=>{
      const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      const timer=setTimeout(()=>finish('Native storage outcome unknown',null,true),timeoutMs);
      pending={id,op,resolve,reject,timer};
      try{port.postMessage('v2|'+id+'|'+op+suffix);}
      catch{finish('Native storage outcome unknown',null,true);}
    });
  }
  function validateRaw(raw){
    try{
      const value=JSON.parse(raw);
      return typeof raw==='string'&&value&&typeof value==='object'&&!Array.isArray(value)&&
        new TextEncoder().encode(raw).length<=maxBytes;
    }catch{return false;}
  }
  return {
    open:(hasLegacy,hasMarker,raw)=>{
      if(typeof hasLegacy!=='boolean'||typeof hasMarker!=='boolean'||!validateRaw(raw))
        return Promise.reject(Error('Invalid native storage snapshot'));
      return request('open','|'+(hasLegacy?'L':'N')+(hasMarker?'1':'0')+'|'+raw);
    },
    replace:(expected,raw)=>{
      if(typeof expected!=='string'||!revisionPattern.test(expected))
        return Promise.reject(Error('Invalid native storage revision'));
      if(!validateRaw(raw))return Promise.reject(Error('Invalid native storage snapshot'));
      return request('replace','|'+expected+'|'+raw);
    },
    close:()=>{
      failed=true;
      port.onmessage=null;
      finish('Native storage closed',null,true);
    }
  };
}

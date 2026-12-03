import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Editor} from '@tiptap/core';
import {NodeSelection,TextSelection} from '@tiptap/pm/state';
import {blockActions,currentBlock,blockActionLabel,canBlockAction,runBlockAction} from '../DocumentEditor/blockActions';
import styles from '../TableContextMenu/index.module.less';

export function BlockMenuItems({editor,onClose}:{editor:Editor;onClose:()=>void}) {
  const mac=/Mac|iPhone|iPad/.test(navigator.platform);
  const table=currentBlock(editor.state)?.node.type.name==='table';
  return <>{blockActions.filter(item=>!table||!['headingUp','headingDown','delete'].includes(item.action)).map(({action,label,shortcut},i)=><div key={action}>
    {[2,5,7].includes(i)&&<div role="separator" className={styles.divider}/>}
    <button type="button" role="menuitem" className={action==='delete'?styles.danger:''} disabled={!canBlockAction(editor,action)}
      onMouseDown={event=>event.preventDefault()} onClick={()=>{onClose();runBlockAction(editor,action);}}>
      <span>{blockActionLabel(editor,action,label)}</span><kbd>{mac?shortcut:shortcut.replaceAll('⌘','Ctrl+').replaceAll('⇧','Shift+').replaceAll('⌥','Alt+')}</kbd>
    </button></div>)}</>;
}
export default function DocumentContextMenu({editor}:{editor:Editor}) {
  const [menu,setMenu]=useState<{x:number;y:number}|null>(null);const ref=useRef<HTMLDivElement>(null);
  const close=()=>setMenu(null);
  useEffect(()=>{
    const dom=editor.view.dom;
    const show=(event:MouseEvent)=>{
      const target=event.target instanceof Element?event.target:null;
      if(!editor.isEditable||editor.view.composing||!target||target.closest('td,th,input,button,select,textarea')) return;
      const atom=target.closest('.local-image,.mermaid-preview');
      if(target.closest('[contenteditable="false"]')&&!atom)return;
      let position:number|undefined;
      try {position=atom?editor.view.posAtDOM(atom.closest('.rich-code-block')??atom,0):editor.view.posAtCoords({left:event.clientX,top:event.clientY})?.pos;} catch { /* Detached views may not provide coordinates. */ }
      if(position==null) {try{position=editor.view.posAtDOM(target,0);}catch{return;}}
      const selection=editor.state.selection;
      // Keep a single-block text selection when right-clicking it; otherwise
      // target the clicked block instead of a stale caret elsewhere.
      if(selection.empty||position<selection.from||position>selection.to) {
        const node=editor.state.doc.nodeAt(position);
        editor.view.dispatch(editor.state.tr.setSelection(node?.isAtom&&node.isBlock?NodeSelection.create(editor.state.doc,position):TextSelection.near(editor.state.doc.resolve(position))));
      }
      event.preventDefault();setMenu({x:event.clientX,y:event.clientY});
    };
    const keyboard=(event:KeyboardEvent)=>{if(event.key==='F10'&&event.shiftKey&&editor.isEditable){event.preventDefault();const bounds=dom.getBoundingClientRect();setMenu({x:bounds.left+20,y:bounds.top+20});}};
    const hide=()=>setMenu(null);
    dom.addEventListener('contextmenu',show);dom.addEventListener('keydown',keyboard);editor.on('update',hide);editor.on('selectionUpdate',hide);
    const observer=new MutationObserver(()=>{if(!editor.isEditable)hide();});observer.observe(dom,{attributes:true,attributeFilter:['contenteditable']});
    return ()=>{dom.removeEventListener('contextmenu',show);dom.removeEventListener('keydown',keyboard);editor.off('update',hide);editor.off('selectionUpdate',hide);observer.disconnect();};
  },[editor]);
  useLayoutEffect(()=>{
    if(!menu||!ref.current)return;const rect=ref.current.getBoundingClientRect();
    const x=Math.max(6,Math.min(menu.x,window.innerWidth-rect.width-6)),y=Math.max(6,Math.min(menu.y,window.innerHeight-rect.height-6));
    if(x!==menu.x||y!==menu.y)setMenu({x,y});
    (ref.current.querySelector<HTMLButtonElement>('button:not(:disabled)')??ref.current).focus({preventScroll:true});
  },[menu?.x,menu?.y]);
  useEffect(()=>{
    if(!menu)return;const outside=(event:PointerEvent)=>{if(!ref.current?.contains(event.target as Node))close();};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('scroll',close,true);window.addEventListener('resize',close);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('scroll',close,true);window.removeEventListener('resize',close);};
  },[!!menu]);
  if(!menu)return null;
  return createPortal(<div tabIndex={-1} role="menu" aria-label="文档块操作" ref={ref} className={styles.menu} style={{left:menu.x,top:menu.y}}
    onContextMenu={event=>event.preventDefault()} onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();editor.view.focus();}
      if(event.key==='Tab')close();
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();
      const buttons=Array.from(ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
    }}><BlockMenuItems editor={editor} onClose={close}/></div>,editor.view.dom.closest('.workspace')??document.body);
}

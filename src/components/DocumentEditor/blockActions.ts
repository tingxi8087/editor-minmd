import { Extension, type Editor } from '@tiptap/core';
import { Fragment, type Node as ProseNode, type ResolvedPos } from '@tiptap/pm/model';
import { NodeSelection, Selection, TextSelection, type EditorState } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';

export type BlockAction = 'insertBefore' | 'insertAfter' | 'delete' | 'moveUp' | 'moveDown' | 'duplicate' | 'headingUp' | 'headingDown';
export const blockActions: {action: BlockAction; label: string; key: string; shortcut: string}[] = [
  {action:'insertBefore',label:'上方插入空段落',key:'Mod-Shift-Enter',shortcut:'⌘⇧Enter'},
  {action:'insertAfter',label:'下方插入空段落',key:'Mod-Enter',shortcut:'⌘Enter'},
  {action:'moveUp',label:'上移当前块',key:'Alt-ArrowUp',shortcut:'⌥↑'},
  {action:'moveDown',label:'下移当前块',key:'Alt-ArrowDown',shortcut:'⌥↓'},
  {action:'duplicate',label:'复制当前块到下方',key:'Alt-Shift-ArrowDown',shortcut:'⌥⇧↓'},
  {action:'headingUp',label:'提升标题级别',key:'Mod-Alt-ArrowUp',shortcut:'⌘⌥↑'},
  {action:'headingDown',label:'降低标题级别',key:'Mod-Alt-ArrowDown',shortcut:'⌘⌥↓'},
  {action:'delete',label:'删除当前块',key:'Mod-Shift-k',shortcut:'⌘⇧K'},
];
type Target = {node:ProseNode; from:number; to:number; depth:number; index:number; parent:ProseNode; $pos:ResolvedPos};
const item = (node:ProseNode) => ['listItem','taskItem'].includes(node.type.name);
// Tables and list items are structural units. Otherwise operate on the nearest
// textblock, preserving blockquote/list containers instead of flattening them.
export function currentBlock(state:EditorState):Target|null {
  const {selection}=state; const $pos=selection.$from;
  let depth=0;
  for(let d=1;d<=$pos.depth;d++) if($pos.node(d).type.name==='table') {depth=d;break;}
  if(!depth) for(let d=$pos.depth;d>0;d--) if(item($pos.node(d))) {depth=d;break;}
  if(!depth && selection instanceof NodeSelection && selection.node.isBlock) {
    const parent=$pos.parent,index=$pos.index();
    return {node:selection.node,from:selection.from,to:selection.to,depth:$pos.depth+1,index,parent,$pos};
  }
  if(!depth) for(let d=$pos.depth;d>0;d--) if($pos.node(d).isBlock) {depth=d;break;}
  if(!depth) return null;
  const from=$pos.before(depth),node=$pos.node(depth),to=from+node.nodeSize;
  if(selection.from<from || selection.to>to) return null;
  return {node,from,to,depth,index:$pos.index(depth-1),parent:$pos.node(depth-1),$pos};
}
function emptySibling(editor:Editor,target:Target) {
  const paragraph=editor.schema.nodes.paragraph.create();
  return item(target.node) ? target.node.type.create({...target.node.attrs,...(target.node.type.name==='taskItem'?{checked:false}:{})},paragraph) : paragraph;
}
export function canBlockAction(editor:Editor,action:BlockAction) {
  if(editor.isDestroyed || !editor.isEditable) return false;
  const target=currentBlock(editor.state); if(!target) return false;
  const {parent,index,node}=target;
  if(action==='headingUp'||action==='headingDown') return node.type.name==='heading' && (action==='headingUp'?node.attrs.level>1:node.attrs.level<6);
  if(action==='moveUp'||action==='moveDown') {
    const neighbor=index+(action==='moveUp'?-1:1);
    if(neighbor<0||neighbor>=parent.childCount) return false;
    const children=action==='moveUp'?[node,parent.child(neighbor)]:[parent.child(neighbor),node];
    return parent.canReplace(Math.min(index,neighbor),Math.max(index,neighbor)+1,Fragment.fromArray(children));
  }
  if(action==='duplicate') return parent.canReplace(index+1,index+1,Fragment.from(node));
  if(action==='insertBefore'||action==='insertAfter') {const at=index+(action==='insertAfter'?1:0);return parent.canReplace(at,at,Fragment.from(emptySibling(editor,target)));}
  return true;
}
export function runBlockAction(editor:Editor,action:BlockAction) {
  if(!canBlockAction(editor,action)||editor.view.composing) return false;
  const target=currentBlock(editor.state)!; const {node,from,to,parent,index}=target;
  const tr=closeHistory(editor.state.tr);
  const select=(position:number) => {
    const old=editor.state.selection;
    if(old instanceof NodeSelection && tr.doc.nodeAt(position)) tr.setSelection(NodeSelection.create(tr.doc,position));
    else {
      const anchor=Math.min(tr.doc.content.size,position+Math.max(1,old.anchor-from));
      const head=Math.min(tr.doc.content.size,position+Math.max(1,old.head-from));
      if(old instanceof TextSelection && tr.doc.resolve(anchor).parent.inlineContent && tr.doc.resolve(head).parent.inlineContent) tr.setSelection(TextSelection.create(tr.doc,anchor,head));
      else tr.setSelection(Selection.near(tr.doc.resolve(Math.min(position+1,tr.doc.content.size))));
    }
  };
  if(action==='headingUp'||action==='headingDown') tr.setNodeMarkup(from,undefined,{...node.attrs,level:node.attrs.level+(action==='headingUp'?-1:1)});
  else if(action==='insertBefore'||action==='insertAfter') {
    const at=action==='insertBefore'?from:to; tr.insert(at,emptySibling(editor,target));
    tr.setSelection(Selection.near(tr.doc.resolve(at+1)));
  } else if(action==='duplicate') {tr.insert(to,node);select(to);}
  else if(action==='moveUp') {
    const previous=parent.child(index-1);const at=from-previous.nodeSize;
    tr.replaceWith(at,to,Fragment.fromArray([node,previous]));select(at);
  } else if(action==='moveDown') {
    const next=parent.child(index+1);tr.replaceWith(from,to+next.nodeSize,Fragment.fromArray([next,node]));select(from+next.nodeSize);
  } else {
    // Removing the last list item removes its list. ProseMirror fills any required
    // empty document/container with a paragraph, keeping the caret editable.
    if(item(node)&&parent.childCount===1) {
      const listFrom=target.$pos.before(target.depth-1);
      tr.deleteRange(listFrom,listFrom+parent.nodeSize);
    } else tr.deleteRange(from,to);
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from,tr.doc.content.size))));
  }
  editor.view.dispatch(tr.scrollIntoView());
  // Stop the next typing transaction from joining this structural operation.
  editor.view.dispatch(closeHistory(editor.state.tr));editor.view.focus();return true;
}
export const DocumentBlockActions=Extension.create({
  name:'documentBlockActions',priority:1100,
  addKeyboardShortcuts(){return Object.fromEntries(blockActions.map(({action,key})=>[key,()=>runBlockAction(this.editor,action)]));},
});
export function blockActionLabel(editor:Editor,action:BlockAction,label:string) {
  const target=currentBlock(editor.state); if(!target) return label;
  if(item(target.node)) return label.replace('空段落','空列表项').replace('当前块','当前列表项');
  if(target.node.type.name==='table') return label.replace('当前块','整个表格');
  if(target.node.type.name==='codeBlock') return label.replace('当前块','整个代码块');
  return label;
}

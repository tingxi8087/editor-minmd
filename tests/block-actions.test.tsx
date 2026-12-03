// @vitest-environment jsdom
import {Editor} from '@tiptap/core';
import {EditorContent} from '@tiptap/react';
import {TextSelection,NodeSelection} from '@tiptap/pm/state';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {editorExtensions} from '../src/components/DocumentEditor/extensions';
import {canBlockAction,currentBlock,runBlockAction} from '../src/components/DocumentEditor/blockActions';
import DocumentContextMenu from '../src/components/DocumentContextMenu';
const editors:Editor[]=[];
Range.prototype.getClientRects=()=>[] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect=()=>new DOMRect();
HTMLElement.prototype.scrollIntoView=vi.fn();
const make=(content:string|object)=>{const editor=new Editor({extensions:editorExtensions(),content,contentType:typeof content==='string'?'markdown':'json'});editors.push(editor);return editor;};
const positions=(editor:Editor)=>{const out:{type:string;pos:number;text:string}[]=[];editor.state.doc.descendants((node,pos)=>{out.push({type:node.type.name,pos,text:node.textContent});});return out;};
const select=(editor:Editor,text:string)=>{const found=positions(editor).find(n=>['paragraph','heading','codeBlock'].includes(n.type)&&n.text===text)!;editor.commands.setTextSelection(found.pos+1);};
afterEach(()=>{cleanup();editors.forEach(e=>e.destroy());editors.length=0;});
describe('document block operations',()=>{
 it('inserts plain empty paragraphs around headings and code without inheriting marks or language',()=>{
  const e=make('# **标题**\n\n```ts\nconst x=1;\n```');select(e,'标题');
  expect(runBlockAction(e,'insertBefore')).toBe(true);expect(e.state.doc.child(0).type.name).toBe('paragraph');expect(e.state.selection.$from.parent.type.name).toBe('paragraph');
  select(e,'const x=1;');runBlockAction(e,'insertAfter');expect(e.state.selection.$from.parent.type.name).toBe('paragraph');expect(e.state.doc.lastChild!.textContent).toBe('');e.state.doc.check();
 });
 it('deletes a whole paragraph and keeps a sole document block editable; each action is one undo step',()=>{
  const e=make('第一段\n\n第二段');select(e,'第一段');const before=e.getJSON();runBlockAction(e,'delete');expect(e.getText()).toBe('第二段');e.commands.undo();expect(e.getJSON()).toEqual(before);e.commands.redo();
  runBlockAction(e,'delete');expect(e.state.doc.childCount).toBe(1);expect(e.state.doc.firstChild!.type.name).toBe('paragraph');expect(e.getText()).toBe('');e.state.doc.check();
 });
 it('moves blocks among siblings and keeps the caret, marks and one-step undo',()=>{
  const e=make('前文\n\n## **目标**\n\n后文');select(e,'目标');e.commands.setTextSelection(e.state.selection.from+1);const offset=e.state.selection.from-currentBlock(e.state)!.from,before=e.getJSON();
  runBlockAction(e,'moveUp');expect(e.state.doc.firstChild!.type.name).toBe('heading');expect(e.state.selection.from-currentBlock(e.state)!.from).toBe(offset);e.commands.undo();expect(e.getJSON()).toEqual(before);
  select(e,'目标');runBlockAction(e,'moveDown');expect(e.state.doc.child(2).type.name).toBe('heading');e.state.doc.check();
 });
 it('duplicates entire code blocks including language; duplication selects the new block',()=>{
  const e=make('```python\nprint(1)\n```');select(e,'print(1)');const before=e.getJSON();runBlockAction(e,'duplicate');
  expect(positions(e).filter(n=>n.type==='codeBlock')).toHaveLength(2);expect(e.state.doc.child(1).toJSON()).toEqual(e.state.doc.child(0).toJSON());expect(currentBlock(e.state)!.index).toBe(1);e.commands.undo();expect(e.getJSON()).toEqual(before);
 });
 it('uses nested task items as units, creates unchecked siblings, and keeps moves inside their list',()=>{
  const e=make('- [x] 第一项\n- [ ] 第二项');select(e,'第一项');expect(currentBlock(e.state)!.node.type.name).toBe('taskItem');expect(canBlockAction(e,'moveUp')).toBe(false);
  runBlockAction(e,'duplicate');expect(e.state.doc.firstChild!.child(1).attrs.checked).toBe(true);
  runBlockAction(e,'insertAfter');expect(e.state.doc.firstChild!.child(2).attrs.checked).toBe(false);expect(e.state.doc.firstChild!.child(2).textContent).toBe('');e.state.doc.check();
 });
 it('removes the last list item without leaving an invalid empty list',()=>{
  const e=make('前文\n\n- 唯一项\n\n后文');select(e,'唯一项');runBlockAction(e,'delete');expect(e.getText()).not.toContain('唯一项');expect(positions(e).some(n=>n.type==='bulletList')).toBe(false);e.state.doc.check();
  const only=make('- 唯一项');select(only,'唯一项');runBlockAction(only,'delete');expect(only.state.doc.firstChild!.type.name).toBe('paragraph');only.state.doc.check();
 });
 it('keeps blockquote paragraphs in their container and prevents moving across its boundary',()=>{
  const e=make('前文\n\n> 引用一\n>\n> 引用二\n\n后文');select(e,'引用一');expect(canBlockAction(e,'moveUp')).toBe(false);runBlockAction(e,'moveDown');expect(e.state.doc.child(1).firstChild!.textContent).toBe('引用二');e.state.doc.check();
 });
 it('treats a table as a whole block, not the paragraph in its cell',()=>{
  const e=make('前文\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n后文');select(e,'1');expect(currentBlock(e.state)!.node.type.name).toBe('table');runBlockAction(e,'insertBefore');expect(e.state.selection.$from.parent.type.name).toBe('paragraph');
  select(e,'1');const before=e.getJSON();runBlockAction(e,'duplicate');expect(positions(e).filter(n=>n.type==='table')).toHaveLength(2);e.commands.undo();expect(e.getJSON()).toEqual(before);e.state.doc.check();
 });
 it('duplicates image atoms without losing src or alt',()=>{
  const e=make({type:'doc',content:[{type:'image',attrs:{src:'assets/a.png',alt:'图片',title:'说明'}}]});e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,0)));
  runBlockAction(e,'duplicate');expect(e.state.doc.child(1).attrs).toEqual(e.state.doc.child(0).attrs);e.state.doc.check();
 });
 it('changes heading levels without losing text or marks and clamps H1/H6',()=>{
  const e=make('## **标题**');select(e,'标题');runBlockAction(e,'headingUp');expect(e.state.doc.firstChild!.attrs.level).toBe(1);expect(canBlockAction(e,'headingUp')).toBe(false);
  for(let i=0;i<5;i++)runBlockAction(e,'headingDown');expect(e.state.doc.firstChild!.attrs.level).toBe(6);expect(canBlockAction(e,'headingDown')).toBe(false);expect(e.state.doc.firstChild!.firstChild!.marks[0].type.name).toBe('bold');
  const p=make('普通段落');select(p,'普通段落');expect(canBlockAction(p,'headingUp')).toBe(false);
 });
 it('refuses selections spanning multiple blocks, read-only editors and composing input',()=>{
  const e=make('第一段\n\n第二段');e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc,1,e.state.doc.content.size-1)));const before=e.getJSON();expect(runBlockAction(e,'delete')).toBe(false);expect(e.getJSON()).toEqual(before);
  select(e,'第一段');e.setEditable(false);expect(runBlockAction(e,'duplicate')).toBe(false);
  e.setEditable(true);vi.spyOn(e.view,'composing','get').mockReturnValue(true);expect(runBlockAction(e,'delete')).toBe(false);
 });
 it('handles real keyboard events for insertion, deletion, movement, copying and headings',()=>{
  const e=make('前文\n\n## 标题\n\n后文');render(<EditorContent editor={e}/>);select(e,'标题');
  fireEvent.keyDown(e.view.dom,{key:'ArrowUp',altKey:true});expect(e.state.doc.firstChild!.textContent).toBe('标题');
  fireEvent.keyDown(e.view.dom,{key:'ArrowDown',altKey:true,shiftKey:true});expect(e.state.doc.child(1).textContent).toBe('标题');
  fireEvent.keyDown(e.view.dom,{key:'ArrowUp',ctrlKey:true,altKey:true});expect(currentBlock(e.state)!.node.attrs.level).toBe(1);
  fireEvent.keyDown(e.view.dom,{key:'Enter',ctrlKey:true,shiftKey:true});expect(e.state.selection.$from.parent.type.name).toBe('paragraph');
  fireEvent.keyDown(e.view.dom,{key:'K',code:'KeyK',keyCode:75,ctrlKey:true,shiftKey:true});expect(e.state.doc.childCount).toBe(4);e.state.doc.check();
 });
});
describe('document context menu',()=>{
 const mount=(e:Editor)=>render(<div className="workspace"><EditorContent editor={e}/><DocumentContextMenu editor={e}/></div>);
 it('targets the right-clicked paragraph instead of the previous caret and supports undo',async()=>{
  const e=make('第一段\n\n第二段');mount(e);select(e,'第一段');const p=e.view.dom.querySelectorAll('p')[1];
  vi.spyOn(e.view,'posAtCoords').mockReturnValue(null);
  fireEvent.contextMenu(p,{clientX:40,clientY:40});await screen.findByRole('menu',{name:'文档块操作'});
  expect((screen.getByRole('menuitem',{name:/降低标题级别/}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('menuitem',{name:/删除当前块/}));expect(e.getText()).toBe('第一段');expect(screen.queryByRole('menu')).toBeNull();e.commands.undo();expect(e.getText()).toContain('第二段');
 });
 it('supports keyboard navigation, Escape, dismissal when read-only, and skips native toolbar inputs',async()=>{
  const e=make('## 标题\n\n正文');mount(e);select(e,'标题');fireEvent.keyDown(e.view.dom,{key:'F10',shiftKey:true});const menu=await screen.findByRole('menu');
  fireEvent.keyDown(menu,{key:'End'});expect(document.activeElement?.textContent).toContain('删除当前块');fireEvent.keyDown(menu,{key:'Escape'});expect(screen.queryByRole('menu')).toBeNull();
  fireEvent.contextMenu(e.view.dom.querySelector('h2')!);await screen.findByRole('menu');act(()=>e.setEditable(false));await waitFor(()=>expect(screen.queryByRole('menu')).toBeNull());
 });
});

it('keeps nested list moves within their own siblings and retains all nested content',()=>{
 const e=make('- 外层一\n  - 子项一\n  - 子项二\n- 外层二');select(e,'子项二');runBlockAction(e,'moveUp');
 const texts=positions(e).filter(n=>n.type==='paragraph'&&n.text).map(n=>n.text);expect(texts).toEqual(['外层一','子项二','子项一','外层二']);expect(canBlockAction(e,'moveUp')).toBe(false);e.state.doc.check();
});
it('isolates typing from a structural operation in undo history',()=>{
 const e=make('正文');select(e,'正文');const before=e.getJSON();runBlockAction(e,'insertBefore');e.commands.insertContent('新输入');
 e.commands.undo();expect(e.state.doc.firstChild!.textContent).toBe('');expect(e.state.doc.childCount).toBe(2);e.commands.undo();expect(e.getJSON()).toEqual(before);
});
it('supports every operation through the menu with single-step undo and heading boundaries',async()=>{
 const e=make('前文\n\n## 标题\n\n后文');render(<><EditorContent editor={e}/><DocumentContextMenu editor={e}/></>);
 for(const label of ['上方插入空段落','下方插入空段落','上移当前块','下移当前块','复制当前块到下方','提升标题级别','降低标题级别','删除当前块']){
  select(e,'标题');const before=e.getJSON();fireEvent.keyDown(e.view.dom,{key:'F10',shiftKey:true});await screen.findByRole('menu');
  fireEvent.click(screen.getByRole('menuitem',{name:new RegExp(label)}));expect(e.getJSON()).not.toEqual(before);e.commands.undo();expect(e.getJSON()).toEqual(before);
 }
});
it('keeps input controls native and allows operations on image node views',async()=>{
 const e=make({type:'doc',content:[{type:'image',attrs:{src:'assets/a.png',alt:'图片'}},{type:'paragraph',content:[{type:'text',text:'后文'}]}]});render(<><EditorContent editor={e}/><DocumentContextMenu editor={e}/></>);
 fireEvent.contextMenu(e.view.dom.querySelector('img')!);await screen.findByRole('menu');fireEvent.click(screen.getByRole('menuitem',{name:/复制当前块到下方/}));expect(positions(e).filter(n=>n.type==='image')).toHaveLength(2);
 const code=make('```ts\nconst x=1;\n```');cleanup();render(<><EditorContent editor={code}/><DocumentContextMenu editor={code}/></>);
 fireEvent.contextMenu(code.view.dom.querySelector('button')!);expect(screen.queryByRole('menu')).toBeNull();
});
it('dismisses with outside click and scroll and clamps menus inside the window',async()=>{
 const e=make('正文');render(<><EditorContent editor={e}/><DocumentContextMenu editor={e}/></>);select(e,'正文');
 fireEvent.keyDown(e.view.dom,{key:'F10',shiftKey:true});const menu=await screen.findByRole('menu');expect(parseFloat(menu.style.left)).toBeGreaterThanOrEqual(6);
 fireEvent.pointerDown(document.body);expect(screen.queryByRole('menu')).toBeNull();
 fireEvent.keyDown(e.view.dom,{key:'F10',shiftKey:true});await screen.findByRole('menu');fireEvent.scroll(window);expect(screen.queryByRole('menu')).toBeNull();
});

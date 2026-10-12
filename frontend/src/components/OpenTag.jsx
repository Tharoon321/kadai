export default function OpenTag({ isOpen }) {
  return isOpen ? <span className="tag tag-open">Open</span> : <span className="tag tag-closed">Closed now</span>
}

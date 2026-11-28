import { forwardRef, lazy, Suspense } from 'react'

// The 3D engine is large, so it is downloaded only when a walkthrough is on screen.
const Walkthrough = lazy(() => import('./Walkthrough'))

export default forwardRef(function Walk3D(props, ref) {
  return (
    <Suspense fallback={<div className="walk"><div className="walk-status" role="status"><span>Loading the scan</span></div></div>}>
      <Walkthrough ref={ref} {...props} />
    </Suspense>
  )
})

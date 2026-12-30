/* @refresh reload */
import { render } from "solid-js/web"
import Finder from "./finder/Finder"

const dispose = render(() => <Finder />, document.getElementById("root")!)

if (import.meta.hot) {
    import.meta.hot.dispose(dispose)
}

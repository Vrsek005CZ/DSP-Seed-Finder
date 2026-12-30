/* @refresh reload */
import { render } from "solid-js/web"
import Finder from "./finder/Finder"
import { startLanguage } from "./finder/lang"

let dispose = () => {}
void startLanguage().then(() => {
    dispose = render(() => <Finder />, document.getElementById("root")!)
})

if (import.meta.hot) {
    import.meta.hot.dispose(() => dispose())
}

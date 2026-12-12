import Home from "@/components/Home/Home"
import styles from "./page.module.scss"

export default function page() {
    return (
        <div className={styles.page}>
            <Home />
        </div>
    )
}
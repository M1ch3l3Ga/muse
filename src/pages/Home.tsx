import { Link } from 'react-router'
import { useCircle } from '../circle'
import { isInstalled } from '../push/subscribe'
import { Posts } from './Posts'
import { ToReview } from './Recommendations'

export function Home() {
  const { toReview, friends } = useCircle()
  return (
    <>
      <h1 className="unseen" tabIndex={-1}>
        Home
      </h1>
      {matchMedia('(pointer: coarse)').matches && !isInstalled() && (
        <p className="box">
          Per usare MUSE come app e ricevere le notifiche, tocca Condividi, poi “Aggiungi alla schermata Home”. La prima
          volta che la apri da lì dovrai accedere di nuovo.
        </p>
      )}
      {toReview.length > 0 && (
        <>
          <h2>{toReview.length === 1 ? 'Consigliata a te' : 'Consigliate a te'}</h2>
          {toReview.map((item) => (
            <ToReview key={item.id} item={item} />
          ))}
          <h2>Dai tuoi amici</h2>
        </>
      )}
      <Posts
        empty={
          <>
            <h2>Qui è ancora silenzioso</h2>
            <p>Condividi la prima canzone{friends.length === 0 && ', oppure trova i tuoi amici'}.</p>
            <Link className="button" to="/discover">
              Cerca una canzone
            </Link>
            {friends.length === 0 && (
              <Link className="button secondary" to="/amici">
                Trova amici
              </Link>
            )}
          </>
        }
      />
    </>
  )
}

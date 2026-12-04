import { iniciar } from '../src/iniciar.js'
import { tratarHttp } from '../src/app.js'

const app = iniciar(() => process.env.URL_BASE || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
export default (req, res) => tratarHttp(app, req, res)

import { Check } from '@material-ui/icons'
import { Alert } from '@material-ui/lab'
import { ReactElement, useState } from 'react'
import { useDispatch } from 'react-redux'
import { fsRecover } from 'ustaxes/redux/fs/Actions'
import { LoadRaw } from 'ustaxes/redux/fs/Load'
import { parseStateFile } from 'ustaxes/redux/fs/parseStateFile'
import { run } from 'ustaxes/core/util'
import SaveToFile from './SaveToFile'
import ClearLocalStorage from './ClearLocalStorage'

const UserSettings = (): ReactElement => {
  const dispatch = useDispatch()
  const [done, setDone] = useState(false)
  const [loadErrors, setLoadErrors] = useState<string[]>([])

  return (
    <>
      <h2>User Settings</h2>
      <h3>Save data</h3>
      <p>Save your data for backup or to import into desktop application</p>
      <SaveToFile variant="contained" color="primary">
        Save data to file
      </SaveToFile>
      <h3>Load data</h3>
      <p>
        Load your saved data from a file. Warning, this will overwrite present
        state.
      </p>
      <LoadRaw
        startIcon={done ? <Check /> : undefined}
        accept="*.json"
        handleData={(contents) => {
          if (!done) {
            run(parseStateFile(contents)).fold(setLoadErrors, () => {
              setLoadErrors([])
              dispatch(fsRecover(contents))
              setDone(true)
            })
          }
        }}
        variant="contained"
        color="primary"
      >
        Load
      </LoadRaw>
      {loadErrors.length > 0 && (
        <Alert severity="error">
          This file could not be loaded:
          <ul>
            {loadErrors.slice(0, 10).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}
      <h3>Delete data</h3>
      <ClearLocalStorage variant="contained" color="primary">
        Clear Local Storage
      </ClearLocalStorage>
    </>
  )
}

export default UserSettings

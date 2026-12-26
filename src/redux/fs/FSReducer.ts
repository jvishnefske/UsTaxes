import { AnyAction, Reducer } from 'redux'
import log from 'ustaxes/core/log'
import { run } from 'ustaxes/core/util'
import { download, stateToString } from '.'
import { USTState } from '../store'
import { FSPersist, FSRecover } from './Actions'
import { parseStateFile } from './parseStateFile'

type PersistActions = FSPersist | FSRecover

/**
 * Extends a reducer to persist and load data
 * to/from an external JSON file.
 * This behaves like a Redux "Middleware", which
 * is basically just a function from reducer to reducer.
 * It will overwrite whatever state exists with whatever
 * state it finds, but needs none of its own state.
 */
export const fsReducer = <S extends USTState, A extends AnyAction>(
  filename: string,
  reducer: Reducer<S, A>
): Reducer<S, A & PersistActions> => {
  return (state: S | undefined, action: A & PersistActions): S => {
    const newState = reducer(state, action)

    switch (action.type) {
      case 'fs/recover': {
        // A file that can't be loaded leaves the current state as it is;
        // the load screen checks the file first and says what is wrong.
        const data = (action as FSRecover).data
        return run(parseStateFile(data)).fold(
          (errors): S => {
            log.error('Could not load saved data', errors)
            return newState
          },
          (loaded): S => ({ ...newState, ...loaded })
        )
      }
      case 'fs/persist': {
        download(filename, stateToString(newState))
        return newState
      }
      default: {
        return newState
      }
    }
  }
}
